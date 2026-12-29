import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { getCurrentUser } from '@/lib/auth';
import { googleConfig, googleErrorMessage } from '@/lib/google-oauth';
import { patioConfig, patioErrorMessage } from '@/lib/patio';
import { safeRedirect } from '@/lib/safe-redirect';
import { loginAction } from '../actions';

type SearchParams = Promise<{ next?: string; error?: string }>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const { next, error } = await searchParams;
  if (await getCurrentUser()) redirect(safeRedirect(next));
  return (
    <LoginForm
      action={loginAction} next={next ? safeRedirect(next) : undefined}
      patioEnabled={patioConfig() !== null} googleEnabled={googleConfig() !== null} initialError={patioErrorMessage(error) ?? googleErrorMessage(error)}
    />
  );
}
