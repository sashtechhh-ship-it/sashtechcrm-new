// Shown instantly while Social Posting loads its data, so the tab never
// looks frozen. Matches the real layout (header, tabs, content cards).
export function SocialSkeleton() {
  const bar = "animate-pulse rounded bg-muted";
  return (
    <div aria-busy="true" aria-label="Loading Social Posting">
      <div className="border-b bg-white px-5 pt-4">
        <div className="flex items-center gap-3">
          <div className={`${bar} h-5 w-32`} />
          <div className={`${bar} ml-auto h-8 w-40`} />
        </div>
        <div className="mt-4 flex gap-4 pb-3">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className={`${bar} h-4 w-16`} />)}
        </div>
      </div>
      <PageSkeleton />
    </div>
  );
}

export function PageSkeleton() {
  const bar = "animate-pulse rounded bg-muted";
  return (
    <div className="space-y-4 p-4 sm:p-6" aria-busy="true">
      <div className={`${bar} h-7 w-56`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className={`${bar} h-20`} />)}
      </div>
      <div className={`${bar} h-64`} />
    </div>
  );
}
