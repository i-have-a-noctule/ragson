import type { components } from "@/shared/api/schema.gen";

export type Benchmark = components["schemas"]["BenchmarkInfo"];
export type BenchmarkName = Benchmark["benchmark_id"];
