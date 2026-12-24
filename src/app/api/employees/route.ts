import { NextResponse } from 'next/server';
import { listEmployees } from '@/lib/attendance-repository';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await listEmployees();
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load employees';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
