import { SkeletonBox } from "@/components/ui/Skeleton";

export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-8">
      <SkeletonBox className="h-12 w-full" />
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <SkeletonBox className="h-8 w-48" />
          <SkeletonBox className="h-24 w-full" />
          <SkeletonBox className="h-12 w-64" />
        </div>
        <SkeletonBox className="h-80 lg:col-span-6" />
      </div>
    </div>
  );
}
