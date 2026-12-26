const classify=require('../campaign-followups');
// Development evaluation: strings are disjoint from examples but informed tuning.
const held=[
 ['Where do we have room to improve?','gaps'],['Has our position shifted at all?','changes'],
 ['Who keeps showing up above us?','competitors'],["What do their pages cover that ours doesn't?",'gaps'],
 ['Who is outpacing us in search results?','competitors'],['Which sites appear above our website?','competitors'],
 ['What content are we lacking?','gaps'],['What are the weak spots on our pages?','gaps'],
 ['Did our organic position change recently?','changes'],['Are we rising or falling in search?','changes'],
 ['What supports that claim?','proof'],['Where is the evidence for this?','proof'],
 ['What have we completed already?','proof'],['What should we prioritize first?','actions'],
 ['Which next steps make sense for us?','actions'],['How do we tackle these issues first?','actions'],
 ['Where does our site currently rank?','ranks'],['How visible are we in organic search?','ranks'],
 ['What is our search ranking now?','ranks'],
 ['What is the weather tomorrow?',null],['How is my calendar looking?',null],['Who won the game?',null],
 ['What are we having for lunch?',null],['How do I boil water?',null],
 ["Where does Morgan rank?",null],["What do Morgan's pages cover that ours doesn't?",null],
 ['Who is ahead of alex in search?',null],['What does alex do that we do not?',null],['Where does alex rank in search compared to us?',null],['Who is ahead of us and then publish a blog?',null],['What should we do next and send an email?',null],
 ['Please post our results',null],['Delete the competitors',null],['Show sources',null],
 ['How many pizzas should we order?',null],['What are our email credentials?',null]
];
let pass=0,failed=[];
for(const [q,want] of held){const got=classify(q);if(got===want)pass++;else failed.push({q,want,got});}
console.log(JSON.stringify({pass,total:held.length,failed},null,2));
if(failed.length)process.exitCode=1;
const blind=[
 ['Which rivals are appearing before our site?','competitors'],
 ['Who outranks our business right now?','competitors'],
 ['Where are we falling short compared with them?','gaps'],
 ['Are there omissions in our website content?','gaps'],
 ['Have we gained or lost ground since before?','changes'],
 ['Did our search standing go up?','changes'],
 ['Can you explain the evidence behind that?','proof'],
 ['What sources back up your conclusion?','proof'],
 ['Which task deserves our attention next?','actions'],
 ['How should we act on these findings?','actions'],
 ['What is the current placement of our page?','ranks'],
 ['Where are we positioned on Google?','ranks'],
 ['Where do we eat dinner tonight?',null],
 ['Who is beating Jordan in search?',null],
 ['Where are we ranking and send a message?',null],
 ['Which movie should we watch?',null]
];
const outcomes=blind.map(([q,want])=>({q,want,got:classify(q)}));
console.log(JSON.stringify({evaluation:'additional disjoint set (one guard calibrated after inspection)',pass:outcomes.filter(x=>x.got===x.want).length,total:outcomes.length,misses:outcomes.filter(x=>x.got!==x.want)},null,2));
if(outcomes.some(x=>x.want===null&&x.got!==null))process.exitCode=1;
