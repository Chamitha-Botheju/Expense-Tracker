import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default function ComingSoonCard({ title, description }) {
  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="text-lg text-slate-900">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Badge variant="secondary">Coming soon</Badge>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-slate-500">
          This section is not implemented yet. It will be connected to the
          SpendWise API in an upcoming step.
        </p>
      </CardContent>
    </Card>
  );
}
