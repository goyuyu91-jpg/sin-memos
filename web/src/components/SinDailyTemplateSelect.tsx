import { insertSinDailyTemplate, SIN_DAILY_TEMPLATES } from "@/sinDailyTemplates";

interface SinDailyTemplateSelectProps {
  content: string;
  onInsert: (content: string) => void;
}

const SinDailyTemplateSelect = ({ content, onInsert }: SinDailyTemplateSelectProps) => (
  <select
    className="sin-daily-template-select"
    value=""
    aria-label="插入每日记录模板"
    onChange={(event) => {
      if (event.target.value) onInsert(insertSinDailyTemplate(content, event.target.value));
    }}
  >
    <option value="" disabled>
      插入每日模板
    </option>
    {SIN_DAILY_TEMPLATES.map((template) => (
      <option key={template.id} value={template.id} title={template.description}>
        {template.label}
      </option>
    ))}
  </select>
);

export default SinDailyTemplateSelect;
