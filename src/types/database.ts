export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          tenant_id: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          tenant_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          tenant_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_products: {
        Row: {
          branch_id: string
          is_available: boolean
          sell_price: number | null
          tenant_id: string
          updated_at: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          is_available?: boolean
          sell_price?: number | null
          tenant_id: string
          updated_at?: string
          variant_id: string
        }
        Update: {
          branch_id?: string
          is_available?: boolean
          sell_price?: number | null
          tenant_id?: string
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_products_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "branch_products_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "branch_products_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          name: string
          phone: string | null
          status: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "brands_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          cash_session_id: string
          created_at: string
          created_by: string
          id: string
          reason: string
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_session_id: string
          created_at?: string
          created_by: string
          id?: string
          reason: string
          tenant_id: string
          type: string
        }
        Update: {
          amount?: number
          cash_session_id?: string
          created_at?: string
          created_by?: string
          id?: string
          reason?: string
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_tenant_id_cash_session_id_fkey"
            columns: ["tenant_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      cash_sessions: {
        Row: {
          branch_id: string
          cashier_id: string
          closed_at: string | null
          counted_cash: number | null
          expected_cash: number | null
          id: string
          note: string | null
          opened_at: string
          opening_cash: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cashier_id: string
          closed_at?: string | null
          counted_cash?: number | null
          expected_cash?: number | null
          id?: string
          note?: string | null
          opened_at?: string
          opening_cash?: number
          tenant_id: string
        }
        Update: {
          branch_id?: string
          cashier_id?: string
          closed_at?: string | null
          counted_cash?: number | null
          expected_cash?: number | null
          id?: string
          note?: string | null
          opened_at?: string
          opening_cash?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_sessions_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_sessions_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          parent_id: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          parent_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_tenant_id_parent_id_fkey"
            columns: ["tenant_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          created_at: string
          credit_limit: number | null
          deleted_at: string | null
          email: string | null
          id: string
          is_member: boolean
          member_number: string | null
          membership_id: string | null
          name: string
          note: string | null
          points_balance: number
          tenant_id: string
          total_spent: number
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          credit_limit?: number | null
          deleted_at?: string | null
          email?: string | null
          id?: string
          is_member?: boolean
          member_number?: string | null
          membership_id?: string | null
          name: string
          note?: string | null
          points_balance?: number
          tenant_id: string
          total_spent?: number
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          credit_limit?: number | null
          deleted_at?: string | null
          email?: string | null
          id?: string
          is_member?: boolean
          member_number?: string | null
          membership_id?: string | null
          name?: string
          note?: string | null
          points_balance?: number
          tenant_id?: string
          total_spent?: number
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_tenant_id_membership_id_fkey"
            columns: ["tenant_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      held_sales: {
        Row: {
          branch_id: string
          cart: NonNullable<Json>
          cashier_id: string
          created_at: string
          id: string
          label: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cart: NonNullable<Json>
          cashier_id: string
          created_at?: string
          id?: string
          label: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          cart?: NonNullable<Json>
          cashier_id?: string
          created_at?: string
          id?: string
          label?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "held_sales_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "held_sales_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      idempotency_keys: {
        Row: {
          created_at: string
          key: string
          request_hash: string
          response: Json | null
          scope: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          request_hash: string
          response?: Json | null
          scope: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          key?: string
          request_hash?: string
          response?: Json | null
          scope?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_sequences: {
        Row: {
          branch_id: string
          doc_type: string
          last_value: number
          period: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          doc_type?: string
          last_value?: number
          period: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          doc_type?: string
          last_value?: number
          period?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_sequences_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      loyalty_redemptions: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          loyalty_transaction_id: string
          points: number
          sale_id: string | null
          tenant_id: string
          value_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          loyalty_transaction_id: string
          points: number
          sale_id?: string | null
          tenant_id: string
          value_amount: number
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          loyalty_transaction_id?: string
          points?: number
          sale_id?: string | null
          tenant_id?: string
          value_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_redemptions_tenant_id_customer_id_fkey"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "loyalty_redemptions_tenant_id_loyalty_transaction_id_fkey"
            columns: ["tenant_id", "loyalty_transaction_id"]
            isOneToOne: false
            referencedRelation: "loyalty_transactions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "loyalty_redemptions_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      loyalty_rules: {
        Row: {
          created_at: string
          expiry_days: number | null
          id: string
          is_active: boolean
          max_redeem_bp: number
          min_redeem_points: number
          point_value: number
          spend_per_point: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expiry_days?: number | null
          id?: string
          is_active?: boolean
          max_redeem_bp?: number
          min_redeem_points?: number
          point_value?: number
          spend_per_point?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expiry_days?: number | null
          id?: string
          is_active?: boolean
          max_redeem_bp?: number
          min_redeem_points?: number
          point_value?: number
          spend_per_point?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_rules_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_transactions: {
        Row: {
          balance_after: number
          created_at: string
          created_by: string | null
          customer_id: string
          expires_at: string | null
          id: string
          note: string | null
          points: number
          sale_id: string | null
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          created_at?: string
          created_by?: string | null
          customer_id: string
          expires_at?: string | null
          id?: string
          note?: string | null
          points: number
          sale_id?: string | null
          tenant_id: string
          type: string
        }
        Update: {
          balance_after?: number
          created_at?: string
          created_by?: string | null
          customer_id?: string
          expires_at?: string | null
          id?: string
          note?: string | null
          points?: number
          sale_id?: string | null
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_transactions_tenant_id_customer_id_fkey"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "loyalty_transactions_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          discount_bp: number
          id: string
          min_total_spent: number
          name: string
          point_multiplier_bp: number
          sort_order: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_bp?: number
          id?: string
          min_total_spent?: number
          name: string
          point_multiplier_bp?: number
          sort_order?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          discount_bp?: number
          id?: string
          min_total_spent?: number
          name?: string
          point_multiplier_bp?: number
          sort_order?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          data: NonNullable<Json>
          dedupe_key: string | null
          id: string
          read_at: string | null
          tenant_id: string
          title: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          id?: string
          read_at?: string | null
          tenant_id: string
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          data?: NonNullable<Json>
          dedupe_key?: string | null
          id?: string
          read_at?: string | null
          tenant_id?: string
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          account_info: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          tenant_id: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_info?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          tenant_id: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Update: {
          account_info?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          tenant_id?: string
          type?: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          code: string
          description: string
          module: string
        }
        ComputedFields: never
        Insert: {
          code: string
          description: string
          module: string
        }
        Update: {
          code?: string
          description?: string
          module?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          code: string
          created_at: string
          description: string | null
          features: NonNullable<Json>
          id: string
          is_active: boolean
          max_branches: number
          max_products: number
          max_users: number
          name: string
          price_monthly: number
          price_yearly: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          max_branches?: number
          max_products?: number
          max_users?: number
          name: string
          price_monthly?: number
          price_yearly?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          max_branches?: number
          max_products?: number
          max_users?: number
          name?: string
          price_monthly?: number
          price_yearly?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      product_barcodes: {
        Row: {
          barcode: string
          created_at: string
          format: Database["public"]["Enums"]["barcode_format"]
          id: string
          is_primary: boolean
          tenant_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          barcode: string
          created_at?: string
          format?: Database["public"]["Enums"]["barcode_format"]
          id?: string
          is_primary?: boolean
          tenant_id: string
          variant_id: string
        }
        Update: {
          barcode?: string
          created_at?: string
          format?: Database["public"]["Enums"]["barcode_format"]
          id?: string
          is_primary?: boolean
          tenant_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_barcodes_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "product_barcodes_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      product_variants: {
        Row: {
          attributes: NonNullable<Json>
          cost_price: number
          created_at: string
          deleted_at: string | null
          id: string
          is_default: boolean
          member_price: number | null
          min_stock: number
          name: string
          product_id: string
          sell_price: number
          sku: string
          status: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at: string
          wholesale_min_qty: number | null
          wholesale_price: number | null
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          cost_price?: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_default?: boolean
          member_price?: number | null
          min_stock?: number
          name?: string
          product_id: string
          sell_price: number
          sku: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at?: string
          wholesale_min_qty?: number | null
          wholesale_price?: number | null
        }
        Update: {
          attributes?: NonNullable<Json>
          cost_price?: number
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_default?: boolean
          member_price?: number | null
          min_stock?: number
          name?: string
          product_id?: string
          sell_price?: number
          sku?: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id?: string
          updated_at?: string
          wholesale_min_qty?: number | null
          wholesale_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_tenant_id_product_id_fkey"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      products: {
        Row: {
          brand_id: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          has_variants: boolean
          id: string
          image_path: string | null
          name: string
          status: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          track_stock: boolean
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          has_variants?: boolean
          id?: string
          image_path?: string | null
          name: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          track_stock?: boolean
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          brand_id?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          has_variants?: boolean
          id?: string
          image_path?: string | null
          name?: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id?: string
          track_stock?: boolean
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_tenant_id_brand_id_fkey"
            columns: ["tenant_id", "brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "products_tenant_id_category_id_fkey"
            columns: ["tenant_id", "category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_tenant_id_unit_id_fkey"
            columns: ["tenant_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          is_super_admin: boolean
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          is_super_admin?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          is_super_admin?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      purchase_items: {
        Row: {
          discount_amount: number
          id: string
          line_total: number
          purchase_id: string
          quantity: number
          received_quantity: number
          tenant_id: string
          unit_cost: number
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          discount_amount?: number
          id?: string
          line_total: number
          purchase_id: string
          quantity: number
          received_quantity?: number
          tenant_id: string
          unit_cost: number
          variant_id: string
        }
        Update: {
          discount_amount?: number
          id?: string
          line_total?: number
          purchase_id?: string
          quantity?: number
          received_quantity?: number
          tenant_id?: string
          unit_cost?: number
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_items_tenant_id_purchase_id_fkey"
            columns: ["tenant_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      purchase_payments: {
        Row: {
          amount: number
          client_tx_id: string
          created_by: string | null
          id: string
          paid_at: string
          payment_method_id: string | null
          purchase_id: string
          reference: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_tx_id?: string
          created_by?: string | null
          id?: string
          paid_at?: string
          payment_method_id?: string | null
          purchase_id: string
          reference?: string | null
          tenant_id: string
        }
        Update: {
          amount?: number
          client_tx_id?: string
          created_by?: string | null
          id?: string
          paid_at?: string
          payment_method_id?: string | null
          purchase_id?: string
          reference?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_payments_tenant_id_payment_method_id_fkey"
            columns: ["tenant_id", "payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_payments_tenant_id_purchase_id_fkey"
            columns: ["tenant_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      purchase_receipt_items: {
        Row: {
          id: string
          purchase_item_id: string
          quantity: number
          receipt_id: string
          tenant_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          purchase_item_id: string
          quantity: number
          receipt_id: string
          tenant_id: string
          unit_cost: number
        }
        Update: {
          id?: string
          purchase_item_id?: string
          quantity?: number
          receipt_id?: string
          tenant_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipt_items_tenant_id_purchase_item_id_fkey"
            columns: ["tenant_id", "purchase_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_items"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_receipt_items_tenant_id_receipt_id_fkey"
            columns: ["tenant_id", "receipt_id"]
            isOneToOne: false
            referencedRelation: "purchase_receipts"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      purchase_receipts: {
        Row: {
          client_tx_id: string
          id: string
          note: string | null
          purchase_id: string
          received_at: string
          received_by: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          client_tx_id: string
          id?: string
          note?: string | null
          purchase_id: string
          received_at?: string
          received_by: string
          tenant_id: string
        }
        Update: {
          client_tx_id?: string
          id?: string
          note?: string | null
          purchase_id?: string
          received_at?: string
          received_by?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipts_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_receipts_tenant_id_purchase_id_fkey"
            columns: ["tenant_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      purchase_return_items: {
        Row: {
          amount: number
          id: string
          purchase_item_id: string
          purchase_return_id: string
          quantity: number
          tenant_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          purchase_item_id: string
          purchase_return_id: string
          quantity: number
          tenant_id: string
          variant_id: string
        }
        Update: {
          amount?: number
          id?: string
          purchase_item_id?: string
          purchase_return_id?: string
          quantity?: number
          tenant_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_return_items_tenant_id_purchase_item_id_fkey"
            columns: ["tenant_id", "purchase_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_items"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_items_tenant_id_purchase_return_id_fkey"
            columns: ["tenant_id", "purchase_return_id"]
            isOneToOne: false
            referencedRelation: "purchase_returns"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      purchase_returns: {
        Row: {
          client_tx_id: string
          created_at: string
          created_by: string | null
          id: string
          purchase_id: string
          reason: string
          return_number: string
          tenant_id: string
          total_amount: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          client_tx_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          purchase_id: string
          reason: string
          return_number: string
          tenant_id: string
          total_amount: number
          warehouse_id: string
        }
        Update: {
          client_tx_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          purchase_id?: string
          reason?: string
          return_number?: string
          tenant_id?: string
          total_amount?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_returns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_returns_tenant_id_purchase_id_fkey"
            columns: ["tenant_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchase_returns_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      purchases: {
        Row: {
          additional_cost: number
          balance: number | null
          branch_id: string
          client_tx_id: string
          created_at: string
          created_by: string | null
          discount_amount: number
          due_date: string | null
          grand_total: number
          id: string
          note: string | null
          order_date: string
          paid_amount: number
          payment_status: Database["public"]["Enums"]["payment_status"]
          po_number: string
          received_at: string | null
          received_by: string | null
          returned_amount: number
          status: string
          subtotal: number
          supplier_credit_amount: number | null
          supplier_id: string
          supplier_invoice_number: string | null
          tax_amount: number
          tenant_id: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          additional_cost?: number
          balance?: never
          branch_id: string
          client_tx_id?: string
          created_at?: string
          created_by?: string | null
          discount_amount?: number
          due_date?: string | null
          grand_total?: number
          id?: string
          note?: string | null
          order_date?: string
          paid_amount?: number
          payment_status?: Database["public"]["Enums"]["payment_status"]
          po_number: string
          received_at?: string | null
          received_by?: string | null
          returned_amount?: number
          status?: string
          subtotal?: number
          supplier_credit_amount?: never
          supplier_id: string
          supplier_invoice_number?: string | null
          tax_amount?: number
          tenant_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          additional_cost?: number
          balance?: never
          branch_id?: string
          client_tx_id?: string
          created_at?: string
          created_by?: string | null
          discount_amount?: number
          due_date?: string | null
          grand_total?: number
          id?: string
          note?: string | null
          order_date?: string
          paid_amount?: number
          payment_status?: Database["public"]["Enums"]["payment_status"]
          po_number?: string
          received_at?: string | null
          received_by?: string | null
          returned_amount?: number
          status?: string
          subtotal?: number
          supplier_credit_amount?: never
          supplier_id?: string
          supplier_invoice_number?: string | null
          tax_amount?: number
          tenant_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchases_tenant_id_supplier_id_fkey"
            columns: ["tenant_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "purchases_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      rate_limit_buckets: {
        Row: {
          hit_count: number
          key: string
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          hit_count: number
          key: string
          updated_at?: string
          window_started_at: string
        }
        Update: {
          hit_count?: number
          key?: string
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      receipt_templates: {
        Row: {
          created_at: string
          footer_text: string | null
          header_text: string | null
          id: string
          is_default: boolean
          name: string
          paper_width: string
          show_address: boolean
          show_cashier: boolean
          show_customer: boolean
          show_logo: boolean
          show_sku: boolean
          show_whatsapp: boolean
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          footer_text?: string | null
          header_text?: string | null
          id?: string
          is_default?: boolean
          name: string
          paper_width?: string
          show_address?: boolean
          show_cashier?: boolean
          show_customer?: boolean
          show_logo?: boolean
          show_sku?: boolean
          show_whatsapp?: boolean
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          footer_text?: string | null
          header_text?: string | null
          id?: string
          is_default?: boolean
          name?: string
          paper_width?: string
          show_address?: boolean
          show_cashier?: boolean
          show_customer?: boolean
          show_logo?: boolean
          show_sku?: boolean
          show_whatsapp?: boolean
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      receivable_payments: {
        Row: {
          amount: number
          client_tx_id: string
          created_by: string
          id: string
          paid_at: string
          payment_method_id: string
          receivable_id: string
          reference: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_tx_id: string
          created_by: string
          id?: string
          paid_at?: string
          payment_method_id: string
          receivable_id: string
          reference?: string | null
          tenant_id: string
        }
        Update: {
          amount?: number
          client_tx_id?: string
          created_by?: string
          id?: string
          paid_at?: string
          payment_method_id?: string
          receivable_id?: string
          reference?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivable_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_payments_tenant_id_payment_method_id_fkey"
            columns: ["tenant_id", "payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "receivable_payments_tenant_id_receivable_id_fkey"
            columns: ["tenant_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      receivable_reminders: {
        Row: {
          channel: string
          id: string
          message: string
          receivable_id: string
          sent_at: string
          sent_by: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          id?: string
          message: string
          receivable_id: string
          sent_at?: string
          sent_by?: string | null
          tenant_id: string
        }
        Update: {
          channel?: string
          id?: string
          message?: string
          receivable_id?: string
          sent_at?: string
          sent_by?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivable_reminders_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_reminders_tenant_id_receivable_id_fkey"
            columns: ["tenant_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      receivables: {
        Row: {
          balance: number | null
          branch_id: string
          created_at: string
          customer_id: string
          due_date: string | null
          id: string
          original_amount: number
          paid_amount: number
          sale_id: string
          status: Database["public"]["Enums"]["receivable_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: never
          branch_id: string
          created_at?: string
          customer_id: string
          due_date?: string | null
          id?: string
          original_amount: number
          paid_amount?: number
          sale_id: string
          status?: Database["public"]["Enums"]["receivable_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          balance?: never
          branch_id?: string
          created_at?: string
          customer_id?: string
          due_date?: string | null
          id?: string
          original_amount?: number
          paid_amount?: number
          sale_id?: string
          status?: Database["public"]["Enums"]["receivable_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivables_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "receivables_tenant_id_customer_id_fkey"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "receivables_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_code: string
          role_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          permission_code: string
          role_id: string
          tenant_id: string
        }
        Update: {
          permission_code?: string
          role_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey"
            columns: ["permission_code"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "role_permissions_tenant_id_role_id_fkey"
            columns: ["tenant_id", "role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          is_owner: boolean
          is_system: boolean
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          is_owner?: boolean
          is_system?: boolean
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          is_owner?: boolean
          is_system?: boolean
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_discounts: {
        Row: {
          amount: number
          approved_by: string | null
          id: string
          kind: Database["public"]["Enums"]["discount_kind"]
          reason: string | null
          sale_id: string
          sale_item_id: string | null
          scope: string
          tenant_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_by?: string | null
          id?: string
          kind: Database["public"]["Enums"]["discount_kind"]
          reason?: string | null
          sale_id: string
          sale_item_id?: string | null
          scope: string
          tenant_id: string
          value: number
        }
        Update: {
          amount?: number
          approved_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["discount_kind"]
          reason?: string | null
          sale_id?: string
          sale_item_id?: string | null
          scope?: string
          tenant_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_discounts_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_discounts_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_discounts_tenant_id_sale_item_id_fkey"
            columns: ["tenant_id", "sale_item_id"]
            isOneToOne: false
            referencedRelation: "sale_items"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      sale_items: {
        Row: {
          discount_amount: number
          id: string
          line_subtotal: number
          line_total: number
          price_tier: string
          product_name: string
          quantity: number
          returned_quantity: number
          sale_id: string
          sku: string
          tenant_id: string
          unit_cost: number
          unit_price: number
          variant_id: string
          variant_name: string
        }
        ComputedFields: never
        Insert: {
          discount_amount?: number
          id?: string
          line_subtotal: number
          line_total: number
          price_tier?: string
          product_name: string
          quantity: number
          returned_quantity?: number
          sale_id: string
          sku: string
          tenant_id: string
          unit_cost?: number
          unit_price: number
          variant_id: string
          variant_name?: string
        }
        Update: {
          discount_amount?: number
          id?: string
          line_subtotal?: number
          line_total?: number
          price_tier?: string
          product_name?: string
          quantity?: number
          returned_quantity?: number
          sale_id?: string
          sku?: string
          tenant_id?: string
          unit_cost?: number
          unit_price?: number
          variant_id?: string
          variant_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      sale_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          payment_method_id: string
          reference: string | null
          sale_id: string
          tenant_id: string
          tendered: number
          type: Database["public"]["Enums"]["payment_type"]
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          payment_method_id: string
          reference?: string | null
          sale_id: string
          tenant_id: string
          tendered: number
          type: Database["public"]["Enums"]["payment_type"]
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          payment_method_id?: string
          reference?: string | null
          sale_id?: string
          tenant_id?: string
          tendered?: number
          type?: Database["public"]["Enums"]["payment_type"]
        }
        Relationships: [
          {
            foreignKeyName: "sale_payments_tenant_id_payment_method_id_fkey"
            columns: ["tenant_id", "payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_payments_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      sale_return_items: {
        Row: {
          id: string
          quantity: number
          refund_amount: number
          sale_item_id: string
          sale_return_id: string
          tenant_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          quantity: number
          refund_amount: number
          sale_item_id: string
          sale_return_id: string
          tenant_id: string
          variant_id: string
        }
        Update: {
          id?: string
          quantity?: number
          refund_amount?: number
          sale_item_id?: string
          sale_return_id?: string
          tenant_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_return_items_tenant_id_sale_item_id_fkey"
            columns: ["tenant_id", "sale_item_id"]
            isOneToOne: false
            referencedRelation: "sale_items"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_return_items_tenant_id_sale_return_id_fkey"
            columns: ["tenant_id", "sale_return_id"]
            isOneToOne: false
            referencedRelation: "sale_returns"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_return_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_return_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      sale_returns: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string
          id: string
          reason: string
          refund_amount: number
          refund_method_id: string | null
          restock: boolean
          return_number: string
          sale_id: string
          tenant_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          created_by: string
          id?: string
          reason: string
          refund_amount: number
          refund_method_id?: string | null
          restock?: boolean
          return_number: string
          sale_id: string
          tenant_id: string
          warehouse_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          reason?: string
          refund_amount?: number
          refund_method_id?: string | null
          restock?: boolean
          return_number?: string
          sale_id?: string
          tenant_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_returns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_returns_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_returns_tenant_id_refund_method_id_fkey"
            columns: ["tenant_id", "refund_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_returns_tenant_id_sale_id_fkey"
            columns: ["tenant_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sale_returns_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      sales: {
        Row: {
          branch_id: string
          cash_session_id: string | null
          cashier_id: string
          change_amount: number
          client_created_at: string | null
          client_tx_id: string
          created_at: string
          customer_id: string | null
          device_id: string | null
          due_amount: number
          due_date: string | null
          grand_total: number
          id: string
          invoice_number: string
          item_discount_total: number
          needs_review: boolean
          note: string | null
          paid_amount: number
          payment_status: Database["public"]["Enums"]["payment_status"]
          price_tier: string
          review_reason: string | null
          shipping_fee: number
          source: string
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          tax_amount: number
          tax_inclusive: boolean
          tax_rate_bp: number
          taxable_amount: number
          tenant_id: string
          tendered_amount: number
          total_cost: number
          transaction_discount: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cash_session_id?: string | null
          cashier_id: string
          change_amount?: number
          client_created_at?: string | null
          client_tx_id: string
          created_at?: string
          customer_id?: string | null
          device_id?: string | null
          due_amount?: number
          due_date?: string | null
          grand_total: number
          id?: string
          invoice_number: string
          item_discount_total?: number
          needs_review?: boolean
          note?: string | null
          paid_amount?: number
          payment_status: Database["public"]["Enums"]["payment_status"]
          price_tier?: string
          review_reason?: string | null
          shipping_fee?: number
          source?: string
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          tax_amount?: number
          tax_inclusive?: boolean
          tax_rate_bp?: number
          taxable_amount: number
          tenant_id: string
          tendered_amount?: number
          total_cost?: number
          transaction_discount?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          warehouse_id: string
        }
        Update: {
          branch_id?: string
          cash_session_id?: string | null
          cashier_id?: string
          change_amount?: number
          client_created_at?: string | null
          client_tx_id?: string
          created_at?: string
          customer_id?: string | null
          device_id?: string | null
          due_amount?: number
          due_date?: string | null
          grand_total?: number
          id?: string
          invoice_number?: string
          item_discount_total?: number
          needs_review?: boolean
          note?: string | null
          paid_amount?: number
          payment_status?: Database["public"]["Enums"]["payment_status"]
          price_tier?: string
          review_reason?: string | null
          shipping_fee?: number
          source?: string
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          tax_amount?: number
          tax_inclusive?: boolean
          tax_rate_bp?: number
          taxable_amount?: number
          tenant_id?: string
          tendered_amount?: number
          total_cost?: number
          transaction_discount?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sales_tenant_id_cash_session_id_fkey"
            columns: ["tenant_id", "cash_session_id"]
            isOneToOne: false
            referencedRelation: "cash_sessions"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sales_tenant_id_customer_id_fkey"
            columns: ["tenant_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sales_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sales_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_accounts: {
        Row: {
          created_at: string
          created_by: string
          id: string
          last_login_at: string | null
          pin_hash: string
          tenant_id: string
          tenant_user_id: string
          updated_at: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          last_login_at?: string | null
          pin_hash: string
          tenant_id: string
          tenant_user_id: string
          updated_at?: string
          username: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          last_login_at?: string | null
          pin_hash?: string
          tenant_id?: string
          tenant_user_id?: string
          updated_at?: string
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_accounts_tenant_id_tenant_user_id_fkey"
            columns: ["tenant_id", "tenant_user_id"]
            isOneToOne: false
            referencedRelation: "tenant_users"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      stock_balances: {
        Row: {
          quantity: number
          tenant_id: string
          updated_at: string
          variant_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          quantity?: number
          tenant_id: string
          updated_at?: string
          variant_id: string
          warehouse_id: string
        }
        Update: {
          quantity?: number
          tenant_id?: string
          updated_at?: string
          variant_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_balances_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_balances_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
          {
            foreignKeyName: "stock_balances_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          balance_after: number | null
          branch_id: string
          created_at: string
          created_by: string | null
          id: number
          movement_type: Database["public"]["Enums"]["stock_movement_type"]
          note: string | null
          quantity: number
          reference_id: string
          reference_type: string
          tenant_id: string
          unit_cost: number | null
          variant_id: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          balance_after?: number | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: never
          movement_type: Database["public"]["Enums"]["stock_movement_type"]
          note?: string | null
          quantity: number
          reference_id: string
          reference_type: string
          tenant_id: string
          unit_cost?: number | null
          variant_id: string
          warehouse_id: string
        }
        Update: {
          balance_after?: number | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: never
          movement_type?: Database["public"]["Enums"]["stock_movement_type"]
          note?: string | null
          quantity?: number
          reference_id?: string
          reference_type?: string
          tenant_id?: string
          unit_cost?: number | null
          variant_id?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
          {
            foreignKeyName: "stock_movements_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      stock_opname_items: {
        Row: {
          counted_qty: number
          difference: number | null
          id: string
          note: string | null
          opname_id: string
          system_qty: number
          tenant_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          counted_qty: number
          difference?: never
          id?: string
          note?: string | null
          opname_id: string
          system_qty: number
          tenant_id: string
          variant_id: string
        }
        Update: {
          counted_qty?: number
          difference?: never
          id?: string
          note?: string | null
          opname_id?: string
          system_qty?: number
          tenant_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_opname_items_tenant_id_opname_id_fkey"
            columns: ["tenant_id", "opname_id"]
            isOneToOne: false
            referencedRelation: "stock_opnames"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_opname_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_opname_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      stock_opnames: {
        Row: {
          branch_id: string
          code: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          status: Database["public"]["Enums"]["document_status"]
          tenant_id: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          code: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["document_status"]
          tenant_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          branch_id?: string
          code?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          status?: Database["public"]["Enums"]["document_status"]
          tenant_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_opnames_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opnames_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opnames_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_opnames_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          id: string
          quantity: number
          received_quantity: number | null
          tenant_id: string
          transfer_id: string
          variant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          quantity: number
          received_quantity?: number | null
          tenant_id: string
          transfer_id: string
          variant_id: string
        }
        Update: {
          id?: string
          quantity?: number
          received_quantity?: number | null
          tenant_id?: string
          transfer_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_tenant_id_transfer_id_fkey"
            columns: ["tenant_id", "transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_transfer_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_transfer_items_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          from_branch_id: string
          from_warehouse_id: string
          id: string
          note: string | null
          received_at: string | null
          received_by: string | null
          sent_at: string | null
          status: string
          tenant_id: string
          to_branch_id: string
          to_warehouse_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          from_branch_id: string
          from_warehouse_id: string
          id?: string
          note?: string | null
          received_at?: string | null
          received_by?: string | null
          sent_at?: string | null
          status?: string
          tenant_id: string
          to_branch_id: string
          to_warehouse_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          from_branch_id?: string
          from_warehouse_id?: string
          id?: string
          note?: string | null
          received_at?: string | null
          received_by?: string | null
          sent_at?: string | null
          status?: string
          tenant_id?: string
          to_branch_id?: string
          to_warehouse_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_tenant_id_from_branch_id_fkey"
            columns: ["tenant_id", "from_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_tenant_id_from_warehouse_id_fkey"
            columns: ["tenant_id", "from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_tenant_id_to_branch_id_fkey"
            columns: ["tenant_id", "to_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_tenant_id_to_warehouse_id_fkey"
            columns: ["tenant_id", "to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      store_settings: {
        Row: {
          address: string | null
          allow_credit_sales: boolean
          allow_negative_stock: boolean
          barcode_format: Database["public"]["Enums"]["barcode_format"]
          barcode_prefix: string
          created_at: string
          currency: string
          email: string | null
          invoice_prefix: string
          invoice_reset: string
          logo_path: string | null
          max_cashier_discount_bp: number
          receipt_paper: string
          social_links: NonNullable<Json>
          store_name: string
          tax_enabled: boolean
          tax_inclusive: boolean
          tax_label: string
          tax_rate_bp: number
          tenant_id: string
          timezone: string
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          allow_credit_sales?: boolean
          allow_negative_stock?: boolean
          barcode_format?: Database["public"]["Enums"]["barcode_format"]
          barcode_prefix?: string
          created_at?: string
          currency?: string
          email?: string | null
          invoice_prefix?: string
          invoice_reset?: string
          logo_path?: string | null
          max_cashier_discount_bp?: number
          receipt_paper?: string
          social_links?: NonNullable<Json>
          store_name: string
          tax_enabled?: boolean
          tax_inclusive?: boolean
          tax_label?: string
          tax_rate_bp?: number
          tenant_id: string
          timezone?: string
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          allow_credit_sales?: boolean
          allow_negative_stock?: boolean
          barcode_format?: Database["public"]["Enums"]["barcode_format"]
          barcode_prefix?: string
          created_at?: string
          currency?: string
          email?: string | null
          invoice_prefix?: string
          invoice_reset?: string
          logo_path?: string | null
          max_cashier_discount_bp?: number
          receipt_paper?: string
          social_links?: NonNullable<Json>
          store_name?: string
          tax_enabled?: boolean
          tax_inclusive?: boolean
          tax_label?: string
          tax_rate_bp?: number
          tenant_id?: string
          timezone?: string
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          paid_at: string | null
          period_months: number
          plan_id: string
          provider: string
          provider_reference: string
          raw_payload: Json | null
          status: string
          subscription_id: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          paid_at?: string | null
          period_months?: number
          plan_id: string
          provider: string
          provider_reference: string
          raw_payload?: Json | null
          status: string
          subscription_id: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          paid_at?: string | null
          period_months?: number
          plan_id?: string
          provider?: string
          provider_reference?: string
          raw_payload?: Json | null
          status?: string
          subscription_id?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          billing_cycle: string
          cancel_at: string | null
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          plan_id: string
          status: Database["public"]["Enums"]["subscription_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string
          cancel_at?: string | null
          created_at?: string
          current_period_end: string
          current_period_start?: string
          id?: string
          plan_id: string
          status?: Database["public"]["Enums"]["subscription_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          billing_cycle?: string
          cancel_at?: string | null
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          plan_id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_name: string | null
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          name: string
          note: string | null
          payment_term_days: number
          phone: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name: string
          note?: string | null
          payment_term_days?: number
          phone?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name?: string
          note?: string | null
          payment_term_days?: number
          phone?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_devices: {
        Row: {
          branch_id: string
          created_at: string
          device_id: string
          id: string
          label: string | null
          last_seen_at: string
          last_sync_at: string | null
          tenant_id: string
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          device_id: string
          id?: string
          label?: string | null
          last_seen_at?: string
          last_sync_at?: string | null
          tenant_id: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          branch_id?: string
          created_at?: string
          device_id?: string
          id?: string
          label?: string | null
          last_seen_at?: string
          last_sync_at?: string | null
          tenant_id?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sync_devices_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "sync_devices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_events: {
        Row: {
          client_event_id: string
          created_at: string
          device_id: string
          entity_id: string | null
          error: string | null
          event_type: string
          id: string
          payload: Json | null
          status: Database["public"]["Enums"]["sync_event_status"]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          client_event_id: string
          created_at?: string
          device_id: string
          entity_id?: string | null
          error?: string | null
          event_type: string
          id?: string
          payload?: Json | null
          status: Database["public"]["Enums"]["sync_event_status"]
          tenant_id: string
        }
        Update: {
          client_event_id?: string
          created_at?: string
          device_id?: string
          entity_id?: string | null
          error?: string | null
          event_type?: string
          id?: string
          payload?: Json | null
          status?: Database["public"]["Enums"]["sync_event_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          all_branches: boolean
          branch_ids: string[]
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          revoked_at: string | null
          role_id: string
          tenant_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          all_branches?: boolean
          branch_ids?: string[]
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          revoked_at?: string | null
          role_id: string
          tenant_id: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          all_branches?: boolean
          branch_ids?: string[]
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          revoked_at?: string | null
          role_id?: string
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_invitations_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_invitations_tenant_id_role_id_fkey"
            columns: ["tenant_id", "role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      tenant_user_branches: {
        Row: {
          branch_id: string
          tenant_id: string
          tenant_user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          tenant_id: string
          tenant_user_id: string
        }
        Update: {
          branch_id?: string
          tenant_id?: string
          tenant_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_user_branches_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tenant_user_branches_tenant_id_tenant_user_id_fkey"
            columns: ["tenant_id", "tenant_user_id"]
            isOneToOne: false
            referencedRelation: "tenant_users"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      tenant_users: {
        Row: {
          all_branches: boolean
          created_at: string
          id: string
          role_id: string
          status: Database["public"]["Enums"]["member_status"]
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_branches?: boolean
          created_at?: string
          id?: string
          role_id: string
          status?: Database["public"]["Enums"]["member_status"]
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          all_branches?: boolean
          created_at?: string
          id?: string
          role_id?: string
          status?: Database["public"]["Enums"]["member_status"]
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_users_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_users_tenant_id_role_id_fkey"
            columns: ["tenant_id", "role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "tenant_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          business_type: string
          created_at: string
          id: string
          name: string
          owner_id: string
          slug: string
          status: Database["public"]["Enums"]["tenant_status"]
          suspended_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_type?: string
          created_at?: string
          id?: string
          name: string
          owner_id: string
          slug: string
          status?: Database["public"]["Enums"]["tenant_status"]
          suspended_reason?: string | null
          updated_at?: string
        }
        Update: {
          business_type?: string
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          slug?: string
          status?: Database["public"]["Enums"]["tenant_status"]
          suspended_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenants_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          allow_decimal: boolean
          created_at: string
          id: string
          name: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_decimal?: boolean
          created_at?: string
          id?: string
          name: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          allow_decimal?: boolean
          created_at?: string
          id?: string
          name?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          branch_id: string
          code: string
          created_at: string
          id: string
          is_default: boolean
          name: string
          status: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          code: string
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          code?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          status?: Database["public"]["Enums"]["record_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_tenant_id_branch_id_fkey"
            columns: ["tenant_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "warehouses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_pos_catalog: {
        Row: {
          allow_decimal: boolean | null
          barcodes: string[] | null
          category_id: string | null
          category_name: string | null
          image_path: string | null
          member_price: number | null
          min_stock: number | null
          product_id: string | null
          product_name: string | null
          sell_price: number | null
          sku: string | null
          tenant_id: string | null
          track_stock: boolean | null
          unit_name: string | null
          updated_at: string | null
          variant_id: string | null
          variant_name: string | null
          wholesale_min_qty: number | null
          wholesale_price: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_stock_overview: {
        Row: {
          branch_id: string | null
          is_low: boolean | null
          min_stock: number | null
          product_id: string | null
          product_name: string | null
          quantity: number | null
          sku: string | null
          tenant_id: string | null
          updated_at: string | null
          variant_id: string | null
          variant_name: string | null
          warehouse_id: string | null
          warehouse_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stock_balances_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "stock_balances_tenant_id_variant_id_fkey"
            columns: ["tenant_id", "variant_id"]
            isOneToOne: false
            referencedRelation: "v_pos_catalog"
            referencedColumns: ["tenant_id", "variant_id"]
          },
          {
            foreignKeyName: "stock_balances_tenant_id_warehouse_id_fkey"
            columns: ["tenant_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
    }
    Functions: {
      activate_owner_login: { Args: { p_pin: string; p_username: string }; Returns: undefined }
      reserve_owner_credentials: {
        Args: { p_auth_user_id: string; p_email: string; p_pin: string; p_username: string }
        Returns: undefined
      }
      accept_invitation: { Args: { p_token: string }; Returns: string }
      adjust_stock: {
        Args: {
          p_actor: string
          p_note: string
          p_quantity: number
          p_tenant: string
          p_type: Database["public"]["Enums"]["stock_movement_type"]
          p_variant: string
          p_warehouse: string
        }
        Returns: number
      }
      commit_sale: { Args: { p: Json }; Returns: Json }
      confirm_stock_opname: {
        Args: { p_actor: string; p_opname: string; p_tenant: string }
        Returns: number
      }
      consume_rate_limit: {
        Args: { p_key: string; p_window_ms: number }
        Returns: {
          hit_count: number
          reset_at: string
        }[]
      }
      create_purchase: {
        Args: {
          p_actor: string
          p_branch_id: string
          p_client_tx_id: string
          p_due_date?: string
          p_items: Json
          p_note?: string
          p_supplier_id: string
          p_tenant: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      create_staff_account: {
        Args: {
          p_created_by: string
          p_pin: string
          p_tenant_id: string
          p_tenant_user_id: string
          p_username: string
        }
        Returns: string
      }
      create_stock_opname: {
        Args: {
          p_actor: string
          p_branch: string
          p_code: string
          p_note?: string
          p_tenant: string
          p_warehouse: string
        }
        Returns: string
      }
      create_stock_transfer: {
        Args: {
          p_actor: string
          p_code: string
          p_from_branch: string
          p_from_warehouse: string
          p_items: Json
          p_note?: string
          p_tenant: string
          p_to_branch: string
          p_to_warehouse: string
        }
        Returns: string
      }
      create_tenant: {
        Args: {
          p_address?: string
          p_branch_name: string
          p_business_type: string
          p_name: string
          p_phone?: string
          p_slug: string
        }
        Returns: string
      }
      dashboard_summary: {
        Args: {
          p_branch?: string
          p_from: string
          p_tenant: string
          p_to: string
        }
        Returns: Json
      }
      delete_product: {
        Args: { p_product: string; p_tenant: string }
        Returns: undefined
      }
      my_permissions: {
        Args: { p_tenant_id: string }
        Returns: {
          is_owner: boolean
          permission_code: string
        }[]
      }
      pay_purchase: {
        Args: {
          p_actor: string
          p_amount: number
          p_client_tx_id: string
          p_payment_method_id: string
          p_purchase_id: string
          p_reference?: string
          p_tenant: string
        }
        Returns: Json
      }
      receive_purchase: {
        Args: {
          p_actor: string
          p_client_tx_id: string
          p_items: Json
          p_note?: string
          p_purchase_id: string
          p_tenant: string
        }
        Returns: Json
      }
      receive_stock_transfer: {
        Args: {
          p_actor: string
          p_received: Json
          p_tenant: string
          p_transfer: string
        }
        Returns: Json
      }
      reset_staff_pin: {
        Args: { p_pin: string; p_tenant_id: string; p_tenant_user_id: string }
        Returns: undefined
      }
      return_purchase: {
        Args: {
          p_actor: string
          p_client_tx_id: string
          p_items: Json
          p_purchase_id: string
          p_reason: string
          p_tenant: string
        }
        Returns: Json
      }
      save_product: { Args: { p: Json }; Returns: string }
      save_product_with_initial_stock: {
        Args: { p_branch?: string; p_initial_stock?: Json; p_product: Json }
        Returns: string
      }
      send_stock_transfer: {
        Args: { p_actor: string; p_tenant: string; p_transfer: string }
        Returns: number
      }
      update_member_access: {
        Args: {
          p_actor: string
          p_all_branches: boolean
          p_branch_ids: string[]
          p_role_id: string
          p_status: Database["public"]["Enums"]["member_status"]
          p_tenant: string
          p_tenant_user_id: string
        }
        Returns: undefined
      }
      update_stock_opname_counts: {
        Args: {
          p_actor: string
          p_counts: Json
          p_opname: string
          p_tenant: string
        }
        Returns: number
      }
      verify_manual_payment: {
        Args: { p_force?: boolean; p_operator: string; p_payment_id: string }
        Returns: Json
      }
      verify_staff_login: {
        Args: { p_pin: string; p_username: string }
        Returns: {
          auth_user_id: string
          tenant_user_id: string
        }[]
      }
      void_sale: {
        Args: {
          p_actor: string
          p_reason: string
          p_sale_id: string
          p_tenant: string
        }
        Returns: Json
      }
    }
    Enums: {
      barcode_format: "EAN13" | "EAN8" | "UPC" | "CODE128" | "CODE39"
      discount_kind: "percent" | "amount"
      document_status: "draft" | "confirmed" | "completed" | "canceled"
      member_status: "active" | "invited" | "disabled"
      payment_status: "paid" | "partial" | "unpaid"
      payment_type: "cash" | "transfer" | "qris" | "ewallet" | "card" | "credit"
      receivable_status:
        | "open"
        | "partial"
        | "paid"
        | "written_off"
        | "canceled"
      record_status: "active" | "inactive"
      sale_status: "completed" | "voided" | "partially_returned" | "returned"
      stock_movement_type:
        | "initial"
        | "sale"
        | "sale_void"
        | "sale_return"
        | "purchase_receipt"
        | "purchase_return"
        | "adjustment_in"
        | "adjustment_out"
        | "damage"
        | "opname"
        | "transfer_out"
        | "transfer_in"
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "canceled"
        | "suspended"
      sync_event_status: "applied" | "duplicate" | "conflict" | "failed"
      tenant_status: "active" | "suspended" | "closed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      barcode_format: ["EAN13", "EAN8", "UPC", "CODE128", "CODE39"],
      discount_kind: ["percent", "amount"],
      document_status: ["draft", "confirmed", "completed", "canceled"],
      member_status: ["active", "invited", "disabled"],
      payment_status: ["paid", "partial", "unpaid"],
      payment_type: ["cash", "transfer", "qris", "ewallet", "card", "credit"],
      receivable_status: ["open", "partial", "paid", "written_off", "canceled"],
      record_status: ["active", "inactive"],
      sale_status: ["completed", "voided", "partially_returned", "returned"],
      stock_movement_type: [
        "initial",
        "sale",
        "sale_void",
        "sale_return",
        "purchase_receipt",
        "purchase_return",
        "adjustment_in",
        "adjustment_out",
        "damage",
        "opname",
        "transfer_out",
        "transfer_in",
      ],
      subscription_status: [
        "trialing",
        "active",
        "past_due",
        "canceled",
        "suspended",
      ],
      sync_event_status: ["applied", "duplicate", "conflict", "failed"],
      tenant_status: ["active", "suspended", "closed"],
    },
  },
} as const
