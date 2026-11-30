import { Module } from "@nestjs/common";

import { PrismaModule } from "../../database/prisma.module";
import { StorageModule } from "../../storage/storage.module";
import { AccessTokenModule } from "../auth/access-token.module";
import { UsersController } from "./users.controller";
import { UsersUnverifiedEmailController } from "./users-unverified-email.controller";
import { UsersUnverifiedEmailService } from "./users-unverified-email.service";
import { CurrentProfessionalProfileService } from "./current-professional-profile.service";
import { CustomerProfileActivationService } from "./customer-profile-activation.service";
import { ProfessionalProfileActivationService } from "./professional-profile-activation.service";
import { UsersAdminStatusService } from "./users-admin-status.service";
import { UsersPasswordService } from "./users-password.service";
import { UsersPhoneService } from "./users-phone.service";
import { ProfessionalVerificationSubmissionService } from "./professional-verification-submission.service";
import { ProfessionalVerificationReviewService } from "./professional-verification-review.service";
import { UsersService } from "./users.service";
import { personalIdentityRecordingProvider } from "./personal-identity-recording.provider";
import { PERSONAL_IDENTITY_RECORDING_SERVICE } from "./personal-identity-recording.provider";
import { PersonalIdentityStatusService } from "./personal-identity-status.service";
import { ProfessionalProfilePhotoService } from "./professional-profile-photo.service";
import { ProfessionalProfilePhotoProcessor } from "./professional-profile-photo.processor";
import { ProfessionalProfilePhotoReadService } from "./professional-profile-photo-read.service";
import { ProfessionalIdentityDocumentService } from "./professional-identity-document.service";
import { ProfessionalIdentityReviewService } from "./professional-identity-review.service";
import { ProfessionalIdentityVerificationStatusService } from "./professional-identity-verification-status.service";
import { ProfessionalPortfolioService } from "./professional-portfolio.service";
import { ProfessionalIdentityEvidenceDisposalService } from "./professional-identity-evidence-disposal.service";

@Module({
  imports: [
    PrismaModule,
    AccessTokenModule,
    StorageModule,
  ],
  controllers: [UsersController, UsersUnverifiedEmailController],
  providers: [
    UsersService,
    UsersUnverifiedEmailService,
    CustomerProfileActivationService,
    ProfessionalProfileActivationService,
    CurrentProfessionalProfileService,
    UsersPhoneService,
    UsersPasswordService,
    UsersAdminStatusService,
    ProfessionalVerificationSubmissionService,
    ProfessionalVerificationReviewService,
    personalIdentityRecordingProvider,
    PersonalIdentityStatusService,
    ProfessionalProfilePhotoService,
    ProfessionalProfilePhotoProcessor,
    ProfessionalProfilePhotoReadService,
    ProfessionalIdentityDocumentService,
    ProfessionalIdentityEvidenceDisposalService,
    ProfessionalIdentityReviewService,
    ProfessionalIdentityVerificationStatusService,
    ProfessionalPortfolioService,
  ],
  exports: [UsersService, ProfessionalProfilePhotoReadService, PERSONAL_IDENTITY_RECORDING_SERVICE],
})
export class UsersModule {}
