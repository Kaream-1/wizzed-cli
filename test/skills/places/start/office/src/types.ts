export interface Customer { id: number; name: string; kind: 'private' | 'company'; city: string; country: string; terms: 'invoice' | 'advance'; }
export interface Article { name: string; stock: number; least: number; }
export interface Piece { article: string; count: number; cents: number; grams: number; }
export interface Order { id: number; customer: number; placed: string; state: 'open' | 'sent' | 'cancelled'; express: boolean; pieces: Piece[]; }
export interface Office { customers: Customer[]; articles: Article[]; orders: Order[]; }
export type Command = (office: Office, words: string[]) => string;
