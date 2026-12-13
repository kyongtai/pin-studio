import {clearSession,json} from "./_lib.js";export default function(req,res){clearSession(res);json(res,200,{ok:true});}
