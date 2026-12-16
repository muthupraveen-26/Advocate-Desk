import { CreateCaseDto } from './create-case.dto';

export class UpdateCaseDto implements Partial<CreateCaseDto> {
  caseTitle?: string;
  caseNumber?: string;
  caseType?: string;
  courtId?: string;
  cnrNumber?: string;
  filingNumber?: string;
  filingDate?: string;
  petitionerName?: string;
  respondentName?: string;
  oppositeParty?: string;
  oppositePartyAdvocate?: string;
  description?: string;
  status?: string;
  priority?: string;
  feeStatus?: 'PENDING' | 'RECEIVED';
  nextHearingDate?: string;
  notes?: string;
  clientIds?: string[];
}
