import { SkeletonBox, TableSkeleton } from "@/components/ui/Skeleton";

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
      <SkeletonBox className="h-9 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SkeletonBox className="h-28" />
        <SkeletonBox className="h-28" />
        <SkeletonBox className="h-28" />
        <SkeletonBox className="h-28" />
      </div>
      <TableSkeleton rows={5} />
    </div>
  );
}
