'use client';

import { notFound, useParams } from 'next/navigation';
import { isResourceKey } from '../config';
import { ResourceList } from './ResourceList';
import { ResourceDetail } from './ResourceDetail';
import { ResourceEditor } from './ResourceEditor';
import { PasswordPage } from './PasswordPage';

function useResource() { const params = useParams<{ resource: string; id?: string }>(); if (!isResourceKey(params.resource)) notFound(); return { resource: params.resource, id: params.id }; }
export function ResourceListRoute() { const { resource } = useResource(); return <ResourceList resource={resource} />; }
export function ResourceCreateRoute() { const { resource } = useResource(); return <ResourceEditor resource={resource} />; }
export function ResourceDetailRoute() { const { resource, id } = useResource(); return <ResourceDetail resource={resource} id={id!} />; }
export function ResourceEditRoute() { const { resource, id } = useResource(); return <ResourceEditor resource={resource} id={id} />; }
export function ResourcePasswordRoute() { const { resource, id } = useResource(); return <PasswordPage resource={resource} id={id} />; }
