import { go } from "@/lib/router";
import { Groups } from "../components/Ownership";
import { PageHeader } from "../components/kit";

export default function GroupsPage() {
  return (<>
    <PageHeader title="Ownership groups" description="Listed companies that own stakes in other listed companies, from the largest-shareholder tables in CSE quarterly reports." />
    <Groups onOpen={(s) => go(["company", s, "ownership"])} />
  </>);
}
