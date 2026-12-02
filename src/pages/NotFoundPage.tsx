import { Ghost } from 'lucide-react';
import { ButtonLink, EmptyState } from '../components/ui';

export default function NotFoundPage({ what = 'page' }: { what?: string }) {
  return (
    <div className="mx-auto max-w-lg py-16">
      <EmptyState icon={<Ghost className="h-6 w-6" />} title={`That ${what} doesn't exist`}>
        <p>It may have been removed, or the link is wrong.</p>
        <ButtonLink to="/" className="mt-6">Back to all games</ButtonLink>
      </EmptyState>
    </div>
  );
}
