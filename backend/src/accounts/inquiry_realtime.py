import asyncio
import logging

from asgiref.sync import async_to_sync
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.layers import get_channel_layer
from django.core.signing import BadSignature, TimestampSigner
from django.db import transaction
from drf_spectacular.utils import extend_schema, inline_serializer
from redis.exceptions import RedisError
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import IsNotParticipant

logger = logging.getLogger(__name__)
ticket_signer = TimestampSigner(salt="accounts.inquiries.websocket.v1", sep=".")
TICKET_MAX_AGE = 30
CONNECTION_MAX_AGE = 30 * 60
REDIS_UNAVAILABLE_CLOSE_CODE = 4503


def inquiry_group(user_id):
    return f"inquiries.user.{user_id}"


class InquirySocketTicketView(APIView):
    permission_classes = [IsAuthenticated, IsNotParticipant]

    @extend_schema(
        request=None,
        responses=inline_serializer("InquirySocketTicket", fields={"ticket": serializers.CharField()}),
    )
    def post(self, request):
        ticket = ticket_signer.sign(str(request.user.pk))
        return Response({"ticket": ticket}, headers={"Cache-Control": "private, no-store"})


class InquiryConsumer(AsyncWebsocketConsumer):
    group_name = None

    async def __call__(self, scope, receive, send):
        try:
            async with asyncio.timeout(CONNECTION_MAX_AGE):
                await super().__call__(scope, receive, send)
        except TimeoutError:
            await self.close(code=4401)
        except RedisError as error:
            logger.warning("Inquiry WebSocket lost its Redis connection: %r", error)
            await self.close(code=REDIS_UNAVAILABLE_CLOSE_CODE)
        finally:
            if self.group_name:
                try:
                    async with asyncio.timeout(2):
                        await self.channel_layer.group_discard(self.group_name, self.channel_name)
                except (RedisError, TimeoutError) as error:
                    logger.warning("Could not remove inquiry WebSocket subscription: %r", error)

    async def connect(self):
        protocols = self.scope["subprotocols"]
        if len(protocols) != 2 or protocols[0] != "inquiries":
            await self.close(code=4401)
            return
        try:
            user_id = ticket_signer.unsign(protocols[1], max_age=TICKET_MAX_AGE)
        except BadSignature:
            await self.close(code=4401)
            return

        group_name = inquiry_group(user_id)
        try:
            async with asyncio.timeout(2):
                await self.channel_layer.group_add(group_name, self.channel_name)
        except (RedisError, TimeoutError) as error:
            logger.warning("Inquiry WebSocket could not subscribe through Redis: %r", error)
            await self.close(code=REDIS_UNAVAILABLE_CLOSE_CODE)
            return
        self.group_name = group_name
        await self.accept(subprotocol="inquiries")
        await self.send(text_data="ready")

    async def receive(self, text_data=None, bytes_data=None):
        if text_data == "ping":
            await self.send(text_data="pong")

    async def inquiry_changed(self, event):
        await self.send(text_data="inquiry.changed")


def notify_inquiry_changed(inquiry):
    """Publish only after the inquiry and its replies become visible to readers."""
    sender_ids = [inquiry.sender_id] if inquiry.sender_id else list(
        User.objects.filter(email__iexact=inquiry.sender_email).values_list("pk", flat=True)
    )
    user_ids = {*sender_ids, inquiry.vendor.user_id}

    async def publish():
        layer = get_channel_layer()
        async with asyncio.timeout(2):
            for user_id in user_ids:
                await layer.group_send(inquiry_group(user_id), {"type": "inquiry.changed"})

    def publish_after_commit():
        try:
            async_to_sync(publish)()
        except (RedisError, TimeoutError) as error:
            logger.warning("Could not publish inquiry WebSocket update through Redis: %r", error)

    transaction.on_commit(publish_after_commit)
