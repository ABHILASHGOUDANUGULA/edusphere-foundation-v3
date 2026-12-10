import ResourceStudio from '@/components/studio/ResourceStudio';

export default async function ChapterStudioPage({ params, searchParams }: {
  params: Promise<{ chapterId: string }>;
  searchParams: Promise<{ project?: string; resource?: string }>;
}) {
  const { chapterId } = await params;
  const { project, resource } = await searchParams;
  return <ResourceStudio chapterId={chapterId} initialProjectId={project || null} initialResourceId={resource || null} />;
}
