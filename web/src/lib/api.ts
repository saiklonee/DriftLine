import { healthSchema, type Health } from '@driftline/shared';

export async function getHealth(): Promise<Health> {
  const response = await fetch('/api/health');
  if (!response.ok) throw new Error(`Health check failed with status ${response.status}`);
  return healthSchema.parse(await response.json());
}
