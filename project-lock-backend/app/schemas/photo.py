from typing import Literal

from pydantic import BaseModel, Field


class PhotoUploaded(BaseModel):
    photo_url: str = Field(description="Link to the new photo (relative to the API address; expires).")


class PhotoSharingRequest(BaseModel):
    share: bool = Field(description="Show my photo on my partner's profile while we're locked.")


ReportReason = Literal["nudity", "not_a_person", "offensive", "other"]


class PhotoReportRequest(BaseModel):
    reason: ReportReason
