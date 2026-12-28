import { buildStudentLoanGuide, studentGuideInput } from "@/lib/student-loan-guide";
import { json, protectedRequest } from "@/lib/private-api";
import { privateError } from "@/lib/session";
import { readJson } from "@/lib/session-http";
export function POST(request:Request) { return protectedRequest(request,async()=>{
  const input=await readJson(request,studentGuideInput); if(input instanceof Response)return input;
  try{return json(buildStudentLoanGuide(input));}catch{return privateError(422,"INVALID_REQUEST","Student guide inputs are outside supported ranges.");}
}); }
