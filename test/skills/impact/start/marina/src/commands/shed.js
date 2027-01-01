import { filled } from '../service/shed.js';

export default marina => `${filled(marina.boats.filter(b => b.kind === 'sail'))} % full`;
