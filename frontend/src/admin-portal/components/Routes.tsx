'use client';

import { notFound, useParams } from 'next/navigation';
import { isResourceKey, isPortalSection, isSurveySetting } from '../config';
import { ResourceList } from './ResourceList';
import { ResourceDetail } from './ResourceDetail';
import { ResourceEditor } from './ResourceEditor';
import { PasswordPage } from './PasswordPage';
import { PortalSettingsPage, SectionDetailPage, SectionEditorPage, SectionListPage } from './SectionPages';

function useResource() { return useParams<{ resource: string; id?: string }>(); }
export function ResourceListRoute() {
  const { resource } = useResource();
  if (isResourceKey(resource)) return <ResourceList resource={resource} />;
  if (!isPortalSection(resource)) notFound();
  if (resource === 'settings') return <PortalSettingsPage />;
  if (resource === 'reports') return <SectionDetailPage resource={resource} />;
  return <SectionListPage resource={resource} />;
}
export function ResourceCreateRoute() {
  const { resource } = useResource();
  if (isResourceKey(resource)) return <ResourceEditor resource={resource} />;
  if (isPortalSection(resource) && isSurveySetting(resource)) return <SectionEditorPage resource={resource} />;
  notFound();
}
export function ResourceDetailRoute() {
  const { resource, id } = useResource();
  if (isResourceKey(resource)) return <ResourceDetail resource={resource} id={id!} />;
  if (isPortalSection(resource) && resource !== 'settings' && resource !== 'reports') return <SectionDetailPage resource={resource} id={id!} />;
  notFound();
}
export function ResourceEditRoute() {
  const { resource, id } = useResource();
  if (isResourceKey(resource)) return <ResourceEditor resource={resource} id={id} />;
  if (isPortalSection(resource) && isSurveySetting(resource)) return <SectionEditorPage resource={resource} id={id} />;
  notFound();
}
export function ResourcePasswordRoute() { const { resource, id } = useResource(); if (!isResourceKey(resource)) notFound(); return <PasswordPage resource={resource} id={id} />; }
