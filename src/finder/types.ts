export interface WorkaroundRecord {
  file: string;
  line: number;
  comment: string;
  owner: string;
  repo: string;
  number: number;
  kind: 'issue' | 'pull-request';
  signal: 'strong' | 'weak';
}
