'use client';

import { useParams } from 'next/navigation';

export default function PublishedResourcePage() {
  const params = useParams<{ publicationId: string }>();
  return <main style={{height:'100vh',margin:0}}><iframe title="Published Edusphere learning resource" sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock" referrerPolicy="no-referrer" src={`/api/published/${params.publicationId}`} style={{width:'100%',height:'100%',border:0}}/></main>;
}
