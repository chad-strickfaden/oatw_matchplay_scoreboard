import { openDb } from "./client";
import { seedIfEmpty } from "./seedLib";

console.log(seedIfEmpty(openDb()));
