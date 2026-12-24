import Module from "node:module";

// "server-only" throws outside a React Server environment, so tests replace it with an empty module.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const original = loader._load;
loader._load = function (request, ...rest) {
  return request === "server-only" ? {} : original.call(this, request, ...rest);
};
