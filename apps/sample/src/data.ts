import type { Edge, GraphData, Node } from 'kg-3d';

export interface NodeMeta {
  level: 0 | 1 | 2 | 3;
  role?: string;
  description?: string;
}

export interface EdgeMeta {
  relation: string;
}

export type SampleNode = Node<NodeMeta>;
export type SampleEdge = Edge<EdgeMeta>;
export type SampleGraph = GraphData<NodeMeta, EdgeMeta>;

const LEVEL_LABELS = ['Core', 'People', 'Projects', 'Skills'] as const;

export const LEVEL_COLORS = ['#EDEDED', '#7FA7C9', '#C9A86A', '#8DB38A'] as const;

const ORG_NODES: Array<{ id: string; label: string; role: string }> = [
  { id: 'org-hq', label: 'Headquarters', role: 'centre' },
  { id: 'org-eng', label: 'Engineering', role: 'division' },
  { id: 'org-design', label: 'Design', role: 'division' },
  { id: 'org-ops', label: 'Operations', role: 'division' },
  { id: 'org-research', label: 'Research', role: 'division' },
];

const PEOPLE = [
  'Ada', 'Alan', 'Grace', 'Linus', 'Margaret', 'Barbara', 'Donald', 'Edsger',
  'Ken', 'Dennis', 'Leslie', 'Radia', 'Tim', 'Vint', 'Frances', 'Katherine',
  'Sophie', 'Jean', 'Niklaus', 'Bjarne', 'Guido', 'Brendan', 'Anders', 'James',
  'Yukihiro', 'Larry', 'Brian', 'Rob', 'Diana', 'Elena', 'Clara', 'Hugo',
  'Iris', 'Omar', 'Nora',
];

const PROJECTS = [
  'Atlas', 'Beacon', 'Cascade', 'Drift', 'Echo', 'Flux', 'Grove', 'Harbor',
  'Iris', 'Juniper', 'Keystone', 'Lattice', 'Mirage', 'North', 'Orbit',
  'Prism', 'Quill', 'Ridge', 'Summit', 'Tide', 'Umbra', 'Vortex', 'Willow',
  'Zenith', 'Aether', 'Bolt', 'Canvas', 'Delta',
];

const SKILLS = [
  'TypeScript', 'Rust', 'Go', 'Python', 'GraphQL', 'SQL', 'Kubernetes',
  'Three.js', 'WebGL', 'Design Systems', 'Research', 'Writing', 'Mentoring',
  'Security', 'CI/CD', 'Data Viz', 'ML Ops', 'Product', 'Facilitation',
  'Accessibility', 'Performance', 'Networking', 'Compilers', 'UX Research',
  'Storytelling', 'Testing', 'Observability', 'API Design', 'Spatial UI',
  'Distributed Systems',
];

function seeded(i: number): number {
  let t = (i * 2654435761) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createSampleGraph(): SampleGraph {
  const nodes: SampleNode[] = [];
  const edges: SampleEdge[] = [];
  let edgeSeq = 0;

  const addEdge = (
    source: string,
    target: string,
    type: string,
    relation: string,
  ) => {
    edges.push({
      id: `e${edgeSeq++}`,
      source,
      target,
      type,
      meta: { relation },
    });
  };

  for (const org of ORG_NODES) {
    nodes.push({
      id: org.id,
      type: 'org',
      label: org.label,
      meta: { level: 0, role: org.role, description: `${org.label} unit` },
    });
  }
  // Connect org hub
  for (let i = 1; i < ORG_NODES.length; i++) {
    addEdge('org-hq', ORG_NODES[i]!.id, 'contains', 'contains');
  }

  const peopleIds: string[] = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    const id = `person-${i}`;
    peopleIds.push(id);
    nodes.push({
      id,
      type: 'person',
      label: PEOPLE[i]!,
      meta: {
        level: 1,
        role: i % 5 === 0 ? 'lead' : 'member',
        description: `Contributor ${PEOPLE[i]}`,
      },
    });
    const org = ORG_NODES[1 + (i % (ORG_NODES.length - 1))]!;
    addEdge(org.id, id, 'employs', 'employs');
  }

  const projectIds: string[] = [];
  for (let i = 0; i < PROJECTS.length; i++) {
    const id = `project-${i}`;
    projectIds.push(id);
    nodes.push({
      id,
      type: 'project',
      label: PROJECTS[i]!,
      meta: {
        level: 2,
        role: 'active',
        description: `Project ${PROJECTS[i]}`,
      },
    });
    // People → projects
    const owner = peopleIds[i % peopleIds.length]!;
    addEdge(owner, id, 'owns', 'owns');
    const collab = peopleIds[Math.floor(seeded(i + 3) * peopleIds.length)]!;
    if (collab !== owner) addEdge(collab, id, 'contributes', 'contributes');
  }

  const skillIds: string[] = [];
  for (let i = 0; i < SKILLS.length; i++) {
    const id = `skill-${i}`;
    skillIds.push(id);
    nodes.push({
      id,
      type: 'skill',
      label: SKILLS[i]!,
      meta: {
        level: 3,
        role: 'capability',
        description: `Skill ${SKILLS[i]}`,
      },
    });
  }

  // Cross-level: projects use skills, people have skills
  for (let i = 0; i < projectIds.length; i++) {
    const s1 = skillIds[i % skillIds.length]!;
    const s2 = skillIds[(i * 3 + 1) % skillIds.length]!;
    addEdge(projectIds[i]!, s1, 'uses', 'uses');
    if (s2 !== s1) addEdge(projectIds[i]!, s2, 'uses', 'uses');
  }
  for (let i = 0; i < peopleIds.length; i++) {
    const s = skillIds[(i * 5) % skillIds.length]!;
    addEdge(peopleIds[i]!, s, 'knows', 'knows');
  }

  // A few peer edges within levels
  for (let i = 0; i < peopleIds.length - 1; i += 4) {
    addEdge(peopleIds[i]!, peopleIds[i + 1]!, 'collaborates', 'collaborates');
  }

  return { nodes, edges };
}

export const LEVELS = LEVEL_LABELS.map((label, level) => ({
  level,
  label,
  color: LEVEL_COLORS[level]!,
}));

/** Colours follow level (0–3); each sample node type maps 1:1 to a level. */
export const nodeTypes = {
  org: { label: 'Organisation', color: LEVEL_COLORS[0], size: 2.2 },
  person: { label: 'Person', color: LEVEL_COLORS[1], size: 1.3 },
  project: { label: 'Project', color: LEVEL_COLORS[2], size: 1.5 },
  skill: { label: 'Skill', color: LEVEL_COLORS[3], size: 1.1 },
};

export const edgeTypes = {
  contains: { label: 'Contains', color: '#555555' },
  employs: { label: 'Employs', color: '#4a4a4a' },
  owns: { label: 'Owns', color: '#5a5a5a' },
  contributes: { label: 'Contributes', color: '#454545' },
  uses: { label: 'Uses', color: '#404040' },
  knows: { label: 'Knows', color: '#3a3a3a' },
  collaborates: { label: 'Collaborates', color: '#505050' },
};
