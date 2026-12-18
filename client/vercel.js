function backendOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('RENDER_BACKEND_ORIGIN must be a public HTTPS origin');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('RENDER_BACKEND_ORIGIN must be a public HTTPS origin');
  }
  return url.origin;
}

const origin = backendOrigin(process.env.RENDER_BACKEND_ORIGIN);

export const config = {
  headers: [
    {
      source: '/api/:path*',
      headers: [
        { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
        { key: 'CDN-Cache-Control', value: 'no-store' },
        { key: 'Vercel-CDN-Cache-Control', value: 'no-store' },
        { key: 'x-vercel-enable-rewrite-caching', value: '0' },
      ],
    },
  ],
  rewrites: [
    { source: '/api/:path*', destination: `${origin}/api/:path*` },
    { source: '/(.*)', destination: '/index.html' },
  ],
};
