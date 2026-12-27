import { replaceD } from "./model.js";
import { invalidateAll } from "./cache.js";

export const setD = value => {
  replaceD(value);
  invalidateAll();
};
