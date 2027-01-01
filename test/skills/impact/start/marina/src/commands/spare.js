import { spare } from '../berths/index.js';
import { berthOf, boatOf } from '../marina.js';
import { metres } from '../text/index.js';

export default (marina, boat, berth) => {
  const left = spare(boatOf(marina, boat), berthOf(marina, berth));
  return left < 0 ? 'no room' : `${metres(left)} left`;
};
