import { buildBusinessFundingPath, businessPathInput } from "@/lib/business-funding-path";
import { json, protectedRequest } from "@/lib/private-api";
import { privateError } from "@/lib/session";
import { readJson } from "@/lib/session-http";
export function POST(request:Request) { return protectedRequest(request,async()=>{
  const input=await readJson(request,businessPathInput); if(input instanceof Response)return input;
  try{return json(buildBusinessFundingPath(input));}catch{return privateError(422,"INVALID_REQUEST","Business guide inputs are outside supported ranges.");}
}); }
