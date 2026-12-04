export const navGroups = [
  { label: 'WORKSPACE', items: [
    { id: 'overview', label: 'Overview', icon: 'LayoutDashboard' },
    { id: 'academics', label: 'Academic Explorer', icon: 'GraduationCap' },
    { id: 'resources', label: 'Resource Library', icon: 'Library' },
    { id: 'interactive', label: 'Interactive Learning', icon: 'Gamepad2' },
    { id: 'assessments', label: 'Assessments', icon: 'ClipboardCheck' },
    { id: 'planning', label: 'Planning', icon: 'CalendarDays' },
  ]},
  { label: 'CREATE & MANAGE', items: [
    { id: 'ai', label: 'AI Studio', icon: 'Sparkles' },
    { id: 'myworkspace', label: 'My Workspace', icon: 'FolderKanban' },
    { id: 'automation', label: 'Automation', icon: 'Workflow' },
  ]},
  { label: 'SYSTEM', items: [
    { id: 'admin', label: 'Administration', icon: 'Settings2' },
  ]},
];

export const resourceTypes = ['All resources','Lesson Plans','Worksheets','Notes','Teaching Aids','Assessments','Games','Presentations','Activities','Projects'];
export const demoResources = [
  { title:'Fractions — Visual Learning Worksheet', type:'Worksheets', subject:'Mathematics', grade:'Class 5', color:'violet', icon:'FileText', updated:'Updated today', description:'Fraction models, equivalent fractions and short practice tasks.' },
  { title:'Plants Around Us — Teaching Plan', type:'Lesson Plans', subject:'EVS', grade:'Class 3', color:'green', icon:'BookOpen', updated:'Updated yesterday', description:'A hands-on observation lesson with discussion and reflection.' },
  { title:'Parts of Speech — Quick Notes', type:'Notes', subject:'English', grade:'Class 5', color:'blue', icon:'NotebookPen', updated:'2 days ago', description:'Student-friendly reference for nouns, pronouns and adjectives.' },
  { title:'Water Cycle — Concept Activity', type:'Activities', subject:'Science', grade:'Class 4', color:'cyan', icon:'Droplets', updated:'3 days ago', description:'Sequence the stages and explain evaporation and condensation.' },
  { title:'Multiplication Challenge', type:'Games', subject:'Mathematics', grade:'Class 4', color:'orange', icon:'Gamepad2', updated:'4 days ago', description:'A quick fluency game with increasing levels of difficulty.' },
  { title:'Competency Check — Shapes', type:'Assessments', subject:'Mathematics', grade:'Class 3', color:'pink', icon:'ClipboardCheck', updated:'Last week', description:'A short formative check on shape recognition and properties.' },
  { title:'Money Handling — Classroom Market', type:'Teaching Aids', subject:'Mathematics', grade:'Class 3', color:'yellow', icon:'Coins', updated:'Last week', description:'Printable price cards and a role-play market activity.' },
  { title:'Our Community — Presentation', type:'Presentations', subject:'EVS', grade:'Class 2', color:'purple', icon:'Presentation', updated:'Last week', description:'A visual presentation starter for community helpers.' },
];
export const statCards = [
  { label:'Resources in library', value:'2,480', delta:'+12 this week', icon:'Library', color:'violet' },
  { label:'Chapters explored', value:'186', delta:'Across 8 curricula', icon:'BookOpen', color:'blue' },
  { label:'Learning activities', value:'64', delta:'Ready to explore', icon:'Gamepad2', color:'green' },
  { label:'AI creations', value:'32', delta:'Drafts & saved items', icon:'Sparkles', color:'orange' },
];
