import ts from "typescript";

const sample = `
interface Address {
  street: string;
  city?: string;
  zip: string | null;
}

interface User extends Address {
  id: string;
  email: string;
  age?: number;
  tags: string[];
  role: "admin" | "user";
  meta: Record<string, string>;
  nested: { a: boolean; b: Date };
}
`;

const source = ts.createSourceFile(
  "sample.ts",
  sample,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TS,
);

function visit(node: ts.Node): void {
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
    const name = node.name.text;
    const members = ts.isInterfaceDeclaration(node)
      ? node.members
      : ts.isTypeLiteralNode(node.type)
        ? node.type.members
        : [];
    console.log(`\n${ts.SyntaxKind[node.kind]} ${name} (${members.length} members)`);
    for (const member of members) {
      if (ts.isPropertySignature(member)) {
        console.log({
          name: member.name.getText(source),
          optional: Boolean(member.questionToken),
          type: member.type?.getText(source),
          kind: member.type ? ts.SyntaxKind[member.type.kind] : "none",
        });
      }
    }
  }
  ts.forEachChild(node, visit);
}

visit(source);
console.log("\nTypeScript compiler API OK:", ts.version);
