import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const title = (searchParams.get('t') || 'Squad Hangout').slice(0, 48);
  const score = (searchParams.get('s') || '100').replace(/[^0-9]/g, '').slice(0, 3) || '100';
  const rawZones =
    searchParams.get('z') || 'Tangerang +2|Negeri Sembilan +1|Pasadena, CA';
  const zones = rawZones
    .split('|')
    .map((z) => z.trim().slice(0, 32))
    .filter(Boolean)
    .slice(0, 5);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#f3f1ec',
          color: '#141619',
          padding: '56px 64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: '#141619',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
                fontWeight: 700,
              }}
            >
              ◷
            </div>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em' }}>
              FairSlot
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: '6px',
              backgroundColor: '#e7f3ec',
              color: '#176645',
              padding: '12px 22px',
              borderRadius: '12px',
              fontSize: '30px',
              fontWeight: 700,
            }}
          >
            <span>{score}</span>
            <span style={{ fontSize: '18px', opacity: 0.75 }}>/100 Fairness</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '60px',
              fontWeight: 700,
              letterSpacing: '-0.03em',
              lineHeight: 1.1,
            }}
          >
            {title}
          </div>
          <div style={{ fontSize: '26px', color: '#4e535c' }}>
            Friend hangout overlap &amp; fair multi-week timezone rotation
          </div>
        </div>

        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
          {zones.map((zone) => (
            <div
              key={zone}
              style={{
                backgroundColor: '#ffffff',
                border: '2px solid #cec9be',
                borderRadius: '999px',
                padding: '12px 24px',
                fontSize: '22px',
                fontWeight: 600,
                color: '#141619',
              }}
            >
              {zone}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
