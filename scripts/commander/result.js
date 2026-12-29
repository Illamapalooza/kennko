// Read only Forge's displayed Bo1 result. Never guess a win from remaining life.
names=>{
 const panel=document.querySelector('#game-over:not([hidden]) .panel')
 if(!panel)return null
 if(panel.classList.contains('draw'))return 'draw'
 if(panel.classList.contains('win'))return names[0]
 const line=panel.querySelector('.sub')?.textContent.trim()||''
 const matching=names.filter(n=>new RegExp('\\b'+n+'\\b','i').test(line))
 return panel.classList.contains('lose')&&matching.length===1&&matching[0]!==names[0]?matching[0]:null
}
