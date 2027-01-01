import { boatOf } from '../marina.js';
import { washPrice } from '../service/wash.js';
import { money } from '../text/index.js';

export default (marina, boat) => money(washPrice(boatOf(marina, boat)));
