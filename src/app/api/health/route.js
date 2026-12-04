import { NextResponse } from 'next/server';
import pool from '@/lib/database/pool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await pool.query('SELECT 1');
    return NextResponse.json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'degraded', database: 'disconnected', error: err.message },
      { status: 503 }
    );
  }
}
