type Primitive = string | number | boolean | symbol | bigint | null | undefined;

// Collects all keys across all union members (distributive)
type AllKeys<T> = T extends Primitive
  ? never
  : T extends object
    ? keyof T
    : never;

// Collects the value type for key K across all union members (preserving optional properties)
type DistributedValue<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never;

// Non-distributive DeepPartial: merges all union members into a single flat partial type
// instead of producing a union of partials (which breaks incremental object building)
export type DeepPartial<T> = [T] extends [Primitive]
  ? T
  : [T] extends [object]
    ? {
        [K in AllKeys<T>]?: [DistributedValue<T, K>] extends [Primitive]
          ? DistributedValue<T, K>
          : DistributedValue<T, K> extends object
            ? DeepPartial<DistributedValue<T, K>>
            : DistributedValue<T, K>;
      }
    : T;
