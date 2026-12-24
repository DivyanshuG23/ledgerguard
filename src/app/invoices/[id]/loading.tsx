import { SkeletonBox } from "@/components/ui/Skeleton";

export default function InspectorLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
      <SkeletonBox className="h-9 w-80" />
      <div className="grid gap-6 lg:grid-cols-12">
        <SkeletonBox className="h-[680px] lg:col-span-6" />
        <div className="space-y-4 lg:col-span-6">
          <SkeletonBox className="h-44" />
          <SkeletonBox className="h-[480px]" />
        </div>
      </div>
    </div>
  );
}
