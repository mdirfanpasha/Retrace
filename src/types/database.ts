export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DbUserRole = "user" | "staff" | "admin";

export interface Database {
  public: {
    Tables: {
      institutions: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string;
          location: Json;
          settings: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string;
          location?: Json;
          settings?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["institutions"]["Insert"]>;
        Relationships: [];
      };
      campus_locations: {
        Row: {
          id: string;
          institution_id: string;
          name: string;
          description: string;
          latitude: number;
          longitude: number;
          radius_meters: number;
          category: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          institution_id: string;
          name: string;
          description?: string;
          latitude: number;
          longitude: number;
          radius_meters?: number;
          category?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["campus_locations"]["Insert"]>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          avatar_url: string | null;
          role: DbUserRole;
          institution_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          email: string;
          avatar_url?: string | null;
          role?: DbUserRole;
          institution_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      lost_reports: {
        Row: {
          id: string;
          report_code: string;
          user_id: string;
          institution_id: string;
          item_name: string;
          category: string;
          brand: string;
          model: string;
          primary_color: string;
          secondary_color: string;
          description: string;
          visual_attributes: Json;
          embedding_vector: number[] | null;
          embedding_status: string;
          image_path: string | null;
          thumbnail_path: string | null;
          last_seen_location: string;
          location_label: string | null;
          latitude: number;
          longitude: number;
          approximate_location: boolean;
          accuracy_meters: number | null;
          location_source: "gps" | "map_pin" | "campus_landmark";
          is_approximate: boolean;
          confirmed_by_user: boolean;
          last_seen_at: string;
          contact_preference: "in_app" | "institutional_desk" | "email";
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          report_code: string;
          user_id: string;
          institution_id: string;
          item_name: string;
          category: string;
          brand?: string;
          model?: string;
          primary_color: string;
          secondary_color?: string;
          description: string;
          visual_attributes?: Json;
          embedding_vector?: number[] | null;
          embedding_status?: string;
          image_path?: string | null;
          thumbnail_path?: string | null;
          last_seen_location: string;
          location_label?: string | null;
          latitude: number;
          longitude: number;
          approximate_location?: boolean;
          accuracy_meters?: number | null;
          location_source?: "gps" | "map_pin" | "campus_landmark";
          is_approximate?: boolean;
          confirmed_by_user?: boolean;
          last_seen_at: string;
          contact_preference?: "in_app" | "institutional_desk" | "email";
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["lost_reports"]["Insert"]>;
        Relationships: [];
      };
      found_reports: {
        Row: {
          id: string;
          report_code: string;
          finder_id: string;
          institution_id: string;
          item_name: string;
          category: string;
          brand: string;
          model: string;
          primary_color: string;
          secondary_color: string;
          description: string;
          visual_attributes: Json;
          image_path: string | null;
          thumbnail_path: string | null;
          found_location: string;
          location_label: string | null;
          latitude: number;
          longitude: number;
          accuracy_meters: number | null;
          location_source: "gps" | "map_pin" | "campus_landmark";
          is_approximate: boolean;
          confirmed_by_user: boolean;
          found_at: string;
          private_storage_location: string;
          staff_reference: string | null;
          contact_preference: "in_app" | "institutional_desk" | "email";
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          report_code: string;
          finder_id: string;
          institution_id: string;
          item_name: string;
          category: string;
          brand?: string;
          model?: string;
          primary_color: string;
          secondary_color?: string;
          description: string;
          visual_attributes?: Json;
          image_path?: string | null;
          thumbnail_path?: string | null;
          found_location: string;
          location_label?: string | null;
          latitude: number;
          longitude: number;
          accuracy_meters?: number | null;
          location_source?: "gps" | "map_pin" | "campus_landmark";
          is_approximate?: boolean;
          confirmed_by_user?: boolean;
          found_at: string;
          private_storage_location: string;
          staff_reference?: string | null;
          contact_preference?: "in_app" | "institutional_desk" | "email";
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["found_reports"]["Insert"]>;
        Relationships: [];
      };
      private_evidence: {
        Row: {
          id: string;
          report_id: string;
          owner_id: string;
          ownership_clues: Json;
          verification_reference: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          report_id: string;
          owner_id: string;
          ownership_clues: Json;
          verification_reference?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["private_evidence"]["Insert"]>;
        Relationships: [];
      };
      cases: {
        Row: {
          id: string;
          case_code: string;
          institution_id: string;
          owner_id: string;
          lost_report_id: string;
          found_report_id: string | null;
          assigned_staff_id: string | null;
          status: string;
          workflow_stage: string;
          recovery_status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          case_code: string;
          institution_id: string;
          owner_id: string;
          lost_report_id: string;
          found_report_id?: string | null;
          assigned_staff_id?: string | null;
          status?: string;
          workflow_stage?: string;
          recovery_status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cases"]["Insert"]>;
        Relationships: [];
      };
      candidate_matches: {
        Row: {
          id: string;
          match_code: string;
          case_id: string;
          lost_report_id: string;
          found_report_id: string;
          image_similarity: number;
          attribute_similarity: number;
          description_similarity: number;
          location_compatibility: number;
          time_compatibility: number;
          distinctive_feature_agreement: number;
          ranking_score: number;
          ranking_label: string;
          recommended_action: string;
          degraded_visual_mode: boolean;
          supporting_evidence: Json;
          contradictions: Json;
          missing_information: Json;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          match_code: string;
          case_id: string;
          lost_report_id: string;
          found_report_id: string;
          image_similarity?: number;
          attribute_similarity?: number;
          description_similarity?: number;
          location_compatibility?: number;
          time_compatibility?: number;
          distinctive_feature_agreement?: number;
          ranking_score?: number;
          ranking_label?: string;
          recommended_action?: string;
          degraded_visual_mode?: boolean;
          supporting_evidence?: Json;
          contradictions?: Json;
          missing_information?: Json;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["candidate_matches"]["Insert"]>;
        Relationships: [];
      };
      camera_registry: {
        Row: {
          id: string;
          camera_code: string;
          institution_id: string;
          camera_name: string;
          location_label: string;
          latitude: number;
          longitude: number;
          coverage_description: string;
          authorized: boolean;
          retention_policy: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          camera_code: string;
          institution_id: string;
          camera_name: string;
          location_label: string;
          latitude: number;
          longitude: number;
          coverage_description: string;
          authorized?: boolean;
          retention_policy?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["camera_registry"]["Insert"]>;
        Relationships: [];
      };
      camera_recordings: {
        Row: {
          id: string;
          recording_code: string;
          camera_id: string;
          institution_id: string;
          uploaded_by: string;
          storage_path: string;
          label: string | null;
          recording_start: string;
          duration_seconds: number;
          processing_status: string;
          synthetic_demo: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          recording_code: string;
          camera_id: string;
          institution_id: string;
          uploaded_by: string;
          storage_path: string;
          label?: string | null;
          recording_start: string;
          duration_seconds?: number;
          processing_status?: string;
          synthetic_demo?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["camera_recordings"]["Insert"]>;
        Relationships: [];
      };
      investigations: {
        Row: {
          id: string;
          case_id: string;
          target_report_id: string;
          initiated_by: string | null;
          status: string;
          search_started_at: string;
          search_completed_at: string | null;
          result_summary: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          case_id: string;
          target_report_id: string;
          initiated_by?: string | null;
          status?: string;
          search_started_at?: string;
          search_completed_at?: string | null;
          result_summary?: Json;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["investigations"]["Insert"]>;
        Relationships: [];
      };
      sightings: {
        Row: {
          id: string;
          sighting_code: string;
          investigation_id: string;
          case_id: string;
          recording_id: string | null;
          camera_id: string | null;
          latitude: number;
          longitude: number;
          observed_at: string;
          timestamp_offset: number;
          bounding_box: Json;
          candidate_object_path: string | null;
          similarity_score: number;
          similarity_evidence: Json;
          review_status: string;
          synthetic_demo: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          sighting_code: string;
          investigation_id: string;
          case_id: string;
          recording_id?: string | null;
          camera_id?: string | null;
          latitude: number;
          longitude: number;
          observed_at: string;
          timestamp_offset?: number;
          bounding_box?: Json;
          candidate_object_path?: string | null;
          similarity_score?: number;
          similarity_evidence?: Json;
          review_status?: string;
          synthetic_demo?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["sightings"]["Insert"]>;
        Relationships: [];
      };
      verifications: {
        Row: {
          id: string;
          verification_code: string;
          case_id: string;
          match_id: string;
          claimant_id: string;
          questions: Json;
          submitted_answers: Json;
          attempts: number;
          max_attempts: number;
          status: string;
          evaluation_notes: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          verification_code: string;
          case_id: string;
          match_id: string;
          claimant_id: string;
          questions?: Json;
          submitted_answers?: Json;
          attempts?: number;
          max_attempts?: number;
          status?: string;
          evaluation_notes?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["verifications"]["Insert"]>;
        Relationships: [];
      };
      agent_runs: {
        Row: {
          id: string;
          run_code: string;
          case_id: string | null;
          case_ref: string | null;
          agent_name: string;
          operation: string;
          input_reference: string;
          structured_output: Json;
          execution_status: string;
          error_message: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          run_code: string;
          case_id?: string | null;
          case_ref?: string | null;
          agent_name: string;
          operation: string;
          input_reference: string;
          structured_output?: Json;
          execution_status: string;
          error_message?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["agent_runs"]["Insert"]>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          notification_code: string;
          user_id: string;
          case_id: string | null;
          type: string;
          message: string;
          is_read: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          notification_code: string;
          user_id: string;
          case_id?: string | null;
          type: string;
          message: string;
          is_read?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["notifications"]["Insert"]>;
        Relationships: [];
      };
      recovery_records: {
        Row: {
          id: string;
          recovery_code: string;
          case_id: string;
          claimant_id: string;
          approved_by: string;
          collection_location: string;
          collection_time: string | null;
          handover_status: "approved" | "completed" | "cancelled";
          handover_notes: string | null;
          handover_completed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          recovery_code: string;
          case_id: string;
          claimant_id: string;
          approved_by: string;
          collection_location: string;
          collection_time?: string | null;
          handover_status?: "approved" | "completed" | "cancelled";
          handover_notes?: string | null;
          handover_completed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["recovery_records"]["Insert"]>;
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          audit_code: string;
          actor_id: string;
          actor_role: string;
          action: string;
          entity_type: string;
          entity_id: string;
          result: string;
          details: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          audit_code: string;
          actor_id: string;
          actor_role: string;
          action: string;
          entity_type: string;
          entity_id: string;
          result: string;
          details?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["audit_logs"]["Insert"]>;
        Relationships: [];
      };
      embedding_cache: {
        Row: {
          sha256: string;
          vector: number[];
          model_identifier: string;
          embedding_version: string;
          created_at: string;
        };
        Insert: {
          sha256: string;
          vector: number[];
          model_identifier: string;
          embedding_version: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["embedding_cache"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
