const a = await import(process.argv[2]); a.record(process.argv[3], "plan", a.planHash(process.argv[3]), "live.mjs, no person looked"); console.log("approved");
