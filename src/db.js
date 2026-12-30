import pg from 'pg';
import {readFile} from 'node:fs/promises';
export const createDB=async url=>{const pool=new pg.Pool({connectionString:url,max:10});await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));return pool;};
export async function transaction(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
