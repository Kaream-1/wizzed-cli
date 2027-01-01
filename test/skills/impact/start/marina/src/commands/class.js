import { classOf } from '../boats/index.js';
import { boatOf } from '../marina.js';

export default (marina, boat) => classOf(boatOf(marina, boat));
