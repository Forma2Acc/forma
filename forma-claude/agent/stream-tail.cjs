'use strict';
// Retain only a possible prefix of the sentinel, never ordinary short output.
function safeOutputLength(text,marker){
 let keep=Math.min(text.length,marker.length-1);
 while(keep>0&&!text.endsWith(marker.slice(0,keep)))keep--;
 return text.length-keep;
}
module.exports={safeOutputLength};
