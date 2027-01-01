import { visitOf } from '../stays/index.js';

// In per cent, for guests who come back.
export const discount = (marina, boat, stay) => visitOf(marina, boat, stay) >= 3 ? 10 : 0;
