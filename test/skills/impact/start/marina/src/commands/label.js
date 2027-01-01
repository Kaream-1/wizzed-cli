import { labelOf } from '../boats/index.js';
import { boatOf } from '../marina.js';

export default (marina, boat) => labelOf(boatOf(marina, boat));
