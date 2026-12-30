import {createOrders} from '../engine.mjs';
export default function handler(req,res){if(req.method!=='GET')return res.status(405).json({error:'GET only'});res.setHeader('Cache-Control','no-store');res.status(200).json({orders:createOrders(),synthetic:true});}
