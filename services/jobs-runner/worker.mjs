// Dedicated scheduler; never accepts a public run request or a caller URL.
export function buildJobsRunner(fetcher=fetch,logger=console){
  return {
    fetch(){return new Response("Not found",{status:404});},
    async scheduled(controller,env){
      const url=new URL(env.JOBS_URL);
      if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/api/jobs"||url.hash||!env.CRON_SECRET||env.CRON_SECRET.length<32)throw Error("Invalid scheduler configuration");
      if(env.JOBS_NETWORK!=="all"&&env.JOBS_NETWORK!=="testnet"&&env.JOBS_NETWORK!=="mainnet")throw Error("Invalid scheduler scope");
      url.search="";
      if(env.JOBS_NETWORK!=="all")url.searchParams.set("network",env.JOBS_NETWORK);
      const headers={authorization:"Bearer "+env.CRON_SECRET};
      if(env.VERCEL_AUTOMATION_BYPASS_SECRET)headers["x-vercel-protection-bypass"]=env.VERCEL_AUTOMATION_BYPASS_SECRET;
      const response=await fetcher(url,{headers,redirect:"error",signal:AbortSignal.timeout(90000)});
      const data=await response.json().catch(()=>null);
      // Only counts and timing; no transaction data, credentials or links.
      logger.info("anyway.jobs.scheduled",{scheduledTime:controller.scheduledTime,network:env.JOBS_NETWORK,http:response.status,webhooks:data?.webhooks??null,reconciled:data?.reconciled??null,claimsReconciled:data?.claimsReconciled??null,failures:data?.failures??null});
      if(!response.ok||!data||data.network!==env.JOBS_NETWORK||data.failures||data.webhooks?.errors)throw Error("Job execution failed");
    }
  };
}
export default buildJobsRunner();
