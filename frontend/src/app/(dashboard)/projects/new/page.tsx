import NewEventPageClient from './NewEventPageClient';

// This route waits for the dashboard session before rendering the form.
export const instant = false;

export default function NewProjectPage() {
  return <NewEventPageClient />;
}
