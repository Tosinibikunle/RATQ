import { notFound } from 'next/navigation';
import { resourceAggregator } from '@/lib/sources/aggregate';
import { ResourceDetailClient } from './ResourceDetailClient';

// No generateStaticParams: on-demand ISR fallback for un-prebuilt slugs isn't
// supported under this app's Cloudflare Pages (@cloudflare/next-on-pages)
// deployment, a slug created after the last build 404s permanently instead of
// rendering on first request. Render fully dynamic instead, ~93 resources
// today, cheap enough that static generation isn't worth the correctness cost.
export const runtime = 'edge';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const resource = await resourceAggregator.get(slug);
  if (!resource) return { title: 'Resource Not Found' };

  return {
    title: resource.name,
    description: resource.description.slice(0, 160),
  };
}

export default async function ResourceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const resource = await resourceAggregator.get(slug);

  if (!resource) {
    notFound();
  }

  return <ResourceDetailClient resource={resource} />;
}
