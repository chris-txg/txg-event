"""
ASGI config for core project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/asgi/
"""

import os

from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import OriginValidator
from django.conf import settings
from django.core.asgi import get_asgi_application
from django.urls import path

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

django_application = get_asgi_application()

# Import the inquiry consumer after Django has loaded the models.
from accounts.inquiry_realtime import InquiryConsumer

application = ProtocolTypeRouter({
    "http": django_application,
    "websocket": OriginValidator(
        URLRouter([path("ws/inquiries/", InquiryConsumer.as_asgi())]),
        settings.CORS_ALLOWED_ORIGINS,
    ),
})
