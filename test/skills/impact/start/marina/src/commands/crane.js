import { boatOf } from '../marina.js';
import { cranePrice } from '../service/crane.js';
import { money } from '../text/index.js';

export default (marina, boat) => money(cranePrice(boatOf(marina, boat)));
