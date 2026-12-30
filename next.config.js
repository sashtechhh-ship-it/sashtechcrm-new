/** @type {import('next').NextConfig} */
const nextConfig={
 // Keep optional verification builds separate from a running development server.
 distDir:process.env.CRM_BUILD_DIR||'.next',
 poweredByHeader:false,
 eslint:{ignoreDuringBuilds:true},
 images:{unoptimized:true},
 async headers(){
  const common=[
   {key:'X-Content-Type-Options',value:'nosniff'},
   {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
   {key:'Strict-Transport-Security',value:'max-age=31536000; includeSubDomains'},
   {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
   {key:'Content-Security-Policy',value:"base-uri 'self'; object-src 'none'; form-action 'self'"},
  ];
  return [
   {source:'/:path*',headers:common},
   {source:'/dashboard/:path*',headers:[{key:'X-Frame-Options',value:'DENY'},{key:'Content-Security-Policy',value:"base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'"}]},
   {source:'/api/:path*',headers:[{key:'Cache-Control',value:'no-store, private'},{key:'X-Frame-Options',value:'DENY'}]},
  ];
 },
};
module.exports=nextConfig;
