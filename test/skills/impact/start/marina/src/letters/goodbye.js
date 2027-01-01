import { boatOf, ownerOf } from '../marina.js';
import { span } from '../stays/index.js';
import { date } from '../text/index.js';

export const goodbye = (marina, stay) => `Dear ${ownerOf(marina, boatOf(marina, stay.boat)).name}, please leave your berth before noon on ${date(span(stay).last)}.`;
