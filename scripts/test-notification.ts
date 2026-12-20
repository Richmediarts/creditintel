import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { sql } from '@vercel/postgres'
import { sendNotification } from 'web-push'
import { validDevice } from '../src/lib/card-push'

// This worker never reads card data or changes the morning delivery marker.
async function run(){
  const vapidDetails = {
    ...JSON.parse(readFileSync(homedir()+'/.config/retteepush/signing.json','utf8')),
    subject:'https://retteewealth.me'
  }
  const jobs=await sql`
    UPDATE card_push_devices SET test_status='sending'
    WHERE test_status='queued' AND test_requested_at > NOW()-INTERVAL '2 minutes'
    RETURNING endpoint,user_id,keys_json,test_requested_at::text AS requested
  `
  for (const {endpoint,user_id,keys_json,requested} of jobs.rows) {
    let status='failed'
    try {
      const device={endpoint,keys:JSON.parse(keys_json)}
      if (!validDevice(device)) throw new Error()
      const payload={title:'CreditIntel test',body:'Push notifications are working on this device.'}
      await sendNotification(device,JSON.stringify(payload),{vapidDetails,TTL:120,timeout:10000,urgency:'high'})
      status='accepted'
    } catch(error) {
      const code=(error as {statusCode?:number}).statusCode
      if (code===404 || code===410) {
        await sql`DELETE FROM card_push_devices WHERE endpoint=${endpoint} AND user_id=${user_id}
          AND test_requested_at=${requested}::timestamptz`
        continue
      }
    }
    await sql`UPDATE card_push_devices SET test_status=${status} WHERE endpoint=${endpoint}
      AND user_id=${user_id} AND test_requested_at=${requested}::timestamptz`
  }
}
run().catch(()=>{console.error('Test notification worker failed');process.exitCode=1})
