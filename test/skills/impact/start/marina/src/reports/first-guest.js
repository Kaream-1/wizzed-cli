import { boatOf } from '../marina.js';
import { book } from '../stays/index.js';

export const firstGuest = marina => { const [stay] = book(marina); return { stay, boat: boatOf(marina, stay.boat) }; };
