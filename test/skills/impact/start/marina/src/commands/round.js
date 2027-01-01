import { inOrder } from '../berths/index.js';

export default marina => inOrder(marina.boats).map(b => b.name).join('\n');
